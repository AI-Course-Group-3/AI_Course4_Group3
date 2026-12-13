import type { Category, MenuItem } from '@prisma/client';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import type { AiChatInput } from '../schemas/ai';

// Port of CustomerAiServiceImpl: Gemini menu assistant with model failover, and the same rule-based
// fallback when GEMINI_API_KEY is empty or every model fails.

type Dish = MenuItem & { category: Category | null };
type ChatResponse = { reply: string; suggestedDishes: ReturnType<typeof toMenuItem>[]; quickSuggestions: string[]; actionType: string };

const DEFAULT_MODEL = 'gemini-flash-lite-latest';
const FAILOVER_MODELS = ['gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent';

async function activeInStockMenu(): Promise<Dish[]> {
  const items = await prisma.menuItem.findMany({ where: { isAvailable: true, isActive: true }, include: { category: true }, orderBy: { id: 'asc' } });
  return items.filter((i) => i.remainingStock == null || i.remainingStock > 0);
}

const toMenuItem = (item: Dish) => ({
  id: item.id,
  categoryId: item.category?.id ?? null,
  categoryName: item.category?.name ?? '',
  sku: item.sku,
  name: item.name,
  description: item.description,
  price: item.price,
  station: item.station,
  tag: item.tag,
  imageUrl: item.imageUrl,
  isAvailable: item.isAvailable,
  remainingStock: item.remainingStock,
  prepTime: '10-15p',
});

export async function chatWithCustomer(input: AiChatInput): Promise<ChatResponse> {
  const menu = await activeInStockMenu();
  const key = env.GEMINI_API_KEY?.trim();
  if (!key || key.includes('YOUR_GEMINI')) return buildFallbackResponse(input, menu);
  const payload = buildGeminiPayload(buildSystemPrompt(menu, input), input);
  const models = [...new Set([env.GEMINI_API_MODEL?.trim() || DEFAULT_MODEL, ...FAILOVER_MODELS])].slice(0, 3);
  for (const model of models) {
    try {
      const res = await fetch(GEMINI_URL.replace('{model}', model), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) {
        const parsed = parseGeminiResponse(await res.text(), menu);
        if (parsed) return parsed;
        console.warn(`[AI] Model [${model}] trả về phản hồi không đúng cấu trúc JSON kỳ vọng, thử model dự phòng tiếp theo.`);
      } else {
        console.warn(`[AI] Model [${model}] trả về HTTP ${res.status}, thử model dự phòng tiếp theo.`);
      }
    } catch (err) {
      console.warn(`[AI] Lỗi khi gọi model Gemini [${model}]: ${(err as Error).message}`);
    }
  }
  return buildFallbackResponse(input, menu);
}

function buildSystemPrompt(menu: Dish[], req: AiChatInput) {
  const guests = req.guestCount ?? 2;
  const lines = [
    "Bạn là 'ROMS Bot' - Trợ lý phục vụ bàn thông minh của nhà hàng cao cấp ROMS Bistro.",
    `Khách hàng đang dùng bữa tại: ${req.tableNumber ?? 'Bàn của bạn'} với số lượng khách: ${guests} người.`,
  ];
  if (req.cartItems && req.cartItems.length > 0) {
    lines.push(`Món ăn khách ĐÃ CHỌN trong giỏ hàng: ${req.cartItems.join(', ')}.`);
    lines.push(
      '- Hãy ưu tiên gợi ý các món ĐI KÈM phù hợp (nước uống, món tráng miệng, món khai vị/ăn kèm) để bổ trợ, tránh gợi ý lại trùng lặp đúng các món khách đã có trong giỏ hàng.',
    );
  }
  lines.push(
    '',
    'NGUYÊN TẮC BẮT BUỘC:',
    '1. NGUYÊN TẮC THỰC ĐƠN: Chỉ được gợi ý các món ăn có trong danh sách thực đơn bên dưới. Tuyệt đối KHÔNG bịa ra món nhà hàng không bán.',
    '2. ĐÚNG NHÓM MÓN & XỬ LÝ MÓN KHÔNG CÓ: Khi khách hỏi một nhóm món cụ thể (ví dụ Đồ uống, Tráng miệng, Món chay...), CHỈ chọn món thực sự thuộc nhóm đó theo Danh mục/Tên món. Nếu thực đơn hiện tại không có hoặc đang tạm hết món thuộc nhóm đó, hãy trả "suggestedDishIds": [] và giải thích lịch sự thay vì nhét món mặn/món chính khác loại vào.',
    "3. RÀNG BUỘC NGÂN SÁCH: Nếu khách hỏi theo mức giá/ngân sách (ví dụ 'dưới 200k', 'khoảng 500k cho 2 người'), hãy tính tổng giá tiền các món sao cho tổng giá <= ngân sách yêu cầu.",
    '4. AN TOÀN DỊ ỨNG & MÓN CHAY: Nếu khách báo ăn chay hoặc dị ứng (hải sản, đậu phộng, bò...), CHỈ ĐƯỢC CHỌN món mà Danh mục/Tên/Mô tả/Nhãn ghi rõ là Món Chay hoặc không có chất gây dị ứng đó. Nếu không chắc chắn, hãy nhắc khách lưu ý thêm với nhân viên phục vụ khi ra món.',
    `5. KHẨU PHẦN ĂN: Cân đối số lượng từ 1 đến 4 món ăn tiêu biểu phù hợp với số lượng ${guests} người.`,
    '6. ĐỊNH DẠNG: Lời thoại bằng tiếng Việt, lịch thiệp, ấm áp, ngắn gọn và súc tích (vì khách đọc trên màn hình điện thoại). BẮT BUỘC trả về kết quả dưới định dạng JSON nguyên bản (Raw JSON) theo cấu trúc mẫu sau, không bọc markdown ```json:',
    '{',
    '  "reply": "Lời thoại tư vấn gửi khách...",',
    '  "suggestedDishIds": [1, 5, 8],',
    '  "quickSuggestions": ["Gợi ý nước uống đi kèm", "Xem món tráng miệng"],',
    '  "actionType": "NONE"',
    '}',
    '',
    'DANH SÁCH THỰC ĐƠN HIỆN CÓ CỦA NHÀ HÀNG (CÒN HÀNG VÀ ĐANG MỞ BÁN):',
  );
  for (const item of menu) {
    lines.push(
      `- [ID: ${item.id}] ${item.name} | Danh mục: ${item.category?.name ?? 'Khác'} | Giá: ${item.price} VNĐ | Nhãn: ${item.tag ?? 'Tiêu chuẩn'} | Mô tả: ${item.description ?? 'Món ăn đặc sắc'}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

function buildGeminiPayload(systemInstruction: string, req: AiChatInput) {
  const contents: { role: string; parts: { text: string }[] }[] = [];
  let hasFirstUser = false;
  for (const h of req.history ?? []) {
    const role = (h.role ?? '').toLowerCase() === 'user' ? 'user' : 'model';
    if (!hasFirstUser && role === 'model') continue; // Gemini requires the conversation to start with a user turn
    hasFirstUser = true;
    contents.push({ role, parts: [{ text: h.text ?? '' }] });
  }
  contents.push({ role: 'user', parts: [{ text: req.message }] });
  return {
    generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents,
  };
}

function stripFences(raw: string) {
  let s = raw.trim();
  if (s.startsWith('```json')) s = s.slice(7);
  if (s.startsWith('```')) s = s.slice(3);
  if (s.endsWith('```')) s = s.slice(0, -3);
  return s.trim();
}

type GeminiPart = { text?: string; thought?: boolean };
function parseGeminiResponse(body: string, menu: Dish[]): ChatResponse | null {
  try {
    const root = JSON.parse(body) as { candidates?: { content?: { parts?: GeminiPart[] } }[] };
    const parts = root.candidates?.[0]?.content?.parts ?? [];
    let text: string | null = null;
    for (const p of parts) {
      if (p.text && p.text.trim()) {
        if (!p.thought) {
          text = p.text;
          break;
        }
        text = p.text;
      }
    }
    if (!text) return null;
    const ai = JSON.parse(stripFences(text)) as { reply?: string; actionType?: string; suggestedDishIds?: unknown[]; quickSuggestions?: unknown[] };
    const byId = new Map(menu.map((m) => [m.id, m]));
    const dishes = (Array.isArray(ai.suggestedDishIds) ? ai.suggestedDishIds : [])
      .map((id) => byId.get(Number(id)))
      .filter((m): m is Dish => !!m)
      .map(toMenuItem);
    const quick = Array.isArray(ai.quickSuggestions) ? ai.quickSuggestions.map(String) : [];
    return {
      reply: typeof ai.reply === 'string' ? ai.reply : 'Dạ ROMS xin chào quý khách!',
      suggestedDishes: dishes,
      quickSuggestions: quick.length > 0 ? quick : ['Món bán chạy', 'Nước uống ngon'],
      actionType: typeof ai.actionType === 'string' ? ai.actionType : 'NONE',
    };
  } catch (err) {
    console.error(`[AI] Không thể bóc tách JSON từ AI: ${(err as Error).message}`);
    return null;
  }
}

// ---------------- Rule-based fallback ----------------

export const normalizeText = (input: string | null | undefined) =>
  (input ?? '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

const containsAny = (text: string, ...keywords: string[]) => {
  if (!text) return false;
  const padded = ` ${text.replace(/[^a-z0-9]+/g, ' ').trim()} `;
  return keywords.some((kw) => padded.includes(` ${kw} `));
};

const isHighlighted = (item: Dish) => {
  const tag = (item.tag ?? '').toLowerCase();
  return tag.includes('bestseller') || tag.includes('chef') || tag.includes('signature');
};
const hotFirst = (a: Dish, b: Dish) => Number(isHighlighted(b)) - Number(isHighlighted(a));
const categoryAndName = (item: Dish) => normalizeText([item.category?.name ?? '', item.name ?? '', item.tag ?? ''].join(' '));

export function extractBudget(normalizedMsg: string): number | null {
  if (!normalizedMsg.trim()) return null;
  const re = /(\d+(?:[.,]\d+)?)\s*(k|nghin|ngan|tr|trieu|d|vnd)?/g;
  for (const m of normalizedMsg.matchAll(re)) {
    const numRaw = m[1].replace(',', '.');
    const unit = m[2] ?? '';
    if (!unit && !numRaw.includes('.') && numRaw.length <= 2) continue;
    if (unit === 'k' || unit === 'nghin' || unit === 'ngan') return parseFloat(numRaw) * 1000;
    if (unit === 'tr' || unit === 'trieu') return parseFloat(numRaw) * 1_000_000;
    const val = Number(m[1].replace(/[.,]/g, ''));
    if (Number.isFinite(val) && val >= 10_000) return val;
  }
  return null;
}

type Rule = {
  trigger: string[];
  category: string[];
  name: string[];
  excluded: string[];
  includeWaiterStation: boolean;
  reply: string;
  emptyReply: string | null;
  quickSuggestions: string[];
};

const RULES: Rule[] = [
  {
    trigger: ['nuoc', 'do uong', 'uong', 'tra', 'ca phe', 'bia', 'ruou', 'cocktail', 'sinh to', 'nuoc ep'],
    category: ['do uong', 'thuc uong', 'nuoc uong', 'nuoc giai khat', 'giai khat', 'beverage', 'drinks', 'tra', 'ca phe'],
    name: ['nuoc loc', 'nuoc suoi', 'nuoc ngot', 'nuoc ep', 'sinh to', 'tra dao', 'tra chanh', 'tra vai', 'tra', 'ca phe', 'espresso', 'latte', 'cappuccino', 'bia', 'ruou vang', 'cocktail', 'mocktail', 'soda', 'lavie', 'coca', 'pepsi', '7up', 'sprite'],
    excluded: ['bo', 'ga', 'heo', 'cuu', 'vit', 'ca hoi', 'tom', 'muc', 'mi', 'mi y', 'sup', 'salad', 'banh mi', 'ham', 'nuong', 'bit tet', 'steak', 'tartare', 'flan', 'pho mai'],
    includeWaiterStation: true,
    reply: 'Dạ nhà hàng hiện có các lựa chọn đồ uống mát lạnh và pha chế đi kèm rất hợp bữa ăn, mời mình tham khảo bên dưới ạ!',
    emptyReply: 'Dạ hiện tại các món đồ uống trên hệ thống đang tạm hết ạ, mình có thể nhờ nhân viên phục vụ hỗ trợ trực tiếp tại bàn nhé ạ!',
    quickSuggestions: ['Món bán chạy nhất', 'Xem món tráng miệng', 'Món thanh đạm'],
  },
  {
    trigger: ['trang mieng', 'banh ngot', 'banh flan', 'flan', 'tiramisu', 'panna cotta', 'mousse', 'che'],
    category: ['trang mieng', 'dessert', 'banh ngot'],
    name: ['trang mieng', 'flan', 'banh flan', 'tiramisu', 'mousse', 'panna cotta', 'pudding', 'cheesecake', 'banh ngot', 'kem tuoi', 'kem vani', 'kem socola', 'che', 'trai cay'],
    excluded: ['banh mi', 'sup', 'bo toi', 'bo', 'ga', 'heo', 'cuu', 'vit', 'ca', 'tom', 'muc', 'mi', 'mi y', 'salad', 'ham', 'nuong', 'tartare'],
    includeWaiterStation: false,
    reply: 'Dạ sau bữa chính, mình dùng thêm các món tráng miệng ngọt dịu bên dưới để kết thúc bữa ăn thật trọn vẹn nhé ạ!',
    emptyReply: 'Dạ hiện tại các món tráng miệng đang tạm hết hoặc chưa phục vụ trong thực đơn hôm nay ạ. Mình tham khảo thêm đồ uống hoặc món khác nhé ạ!',
    quickSuggestions: ['Gợi ý đồ uống đi kèm', 'Món bán chạy nhất'],
  },
  {
    trigger: ['chay', 'thanh dam', 'it dau', 'salad', 'rau', 'healthy', 'nhe bung'],
    category: ['chay', 'thanh dam', 'salad', 'khai vi', 'healthy'],
    name: ['chay', 'thanh dam', 'salad', 'rau', 'healthy', 'nam', 'dau hu', 'sup bi do', 'bi do'],
    excluded: ['bo', 'ga', 'heo', 'cuu', 'vit', 'ca hoi', 'tom', 'muc', 'tartare', 'steak', 'bit tet'],
    includeWaiterStation: false,
    reply: 'Dạ nếu mình ưu tiên vị thanh đạm, ít dầu mỡ và nhẹ bụng, em xin gợi ý các món tươi ngon phù hợp bên dưới ạ!',
    emptyReply: 'Dạ hiện tại các món chay/thanh đạm đang tạm hết trên menu ạ. Mình có thể báo trực tiếp nhân viên để bếp điều chỉnh riêng nhé ạ!',
    quickSuggestions: ['Gợi ý đồ uống thanh mát', 'Xem món tráng miệng', 'Món bán chạy nhất'],
  },
  {
    trigger: ['hai san', 'tom', 'ca hoi', 'ca ngu', 'muc', 'cua', 'oc', 'so', 'seafood'],
    category: ['hai san', 'seafood'],
    name: ['hai san', 'tom', 'ca hoi', 'ca ngu', 'muc', 'cua', 'oc', 'so', 'tartare', 'seafood'],
    excluded: ['bo', 'ga', 'heo', 'cuu', 'vit', 'flan'],
    includeWaiterStation: false,
    reply: 'Dạ hải sản tươi ngon bên em chế biến trong ngày rất được ưa chuộng. Mình xem thử các món hải sản nổi bật bên dưới nhé ạ!',
    emptyReply: 'Dạ các món hải sản hiện đang tạm hết ạ, mời mình tham khảo các món thịt bò hoặc món bán chạy khác nhé ạ!',
    quickSuggestions: ['Gợi ý đồ uống đi kèm', 'Có món salad khai vị không?', 'Xem món tráng miệng'],
  },
  {
    trigger: ['bo', 'wagyu', 'steak', 'bit tet', 'beef'],
    category: ['thit bo', 'steak', 'bit tet'],
    name: ['bo', 'wagyu', 'steak', 'bit tet', 'than bo', 'than ngoai bo', 'thit bo', 'beef'],
    excluded: ['banh mi bo toi', 'bo toi'],
    includeWaiterStation: false,
    reply: 'Dạ các món thịt bò nướng và sốt đậm vị là điểm nhấn tại ROMS Bistro, mời mình tham khảo những phần ngon nhất bên dưới ạ!',
    emptyReply: 'Dạ các món thịt bò hiện đang tạm hết ạ, mình tham khảo thử hải sản hoặc món khác nhé ạ!',
    quickSuggestions: ['Gợi ý salad ăn kèm', 'Gợi ý đồ uống đi kèm', 'Xem món tráng miệng'],
  },
  {
    trigger: ['tre em', 'be', 'tre nho', 'khong cay', 'gia dinh'],
    category: ['sup', 'mi y', 'trang mieng'],
    name: ['sup', 'mi y', 'ga', 'banh mi', 'bo toi', 'flan', 'khoai', 'chao'],
    excluded: ['ruou', 'bia', 'cocktail', 'ot', 'cay'],
    includeWaiterStation: false,
    reply: 'Dạ với các bé và gia đình, em chọn những món vị dịu nhẹ, mềm dễ ăn và không cay bên dưới để cả nhà cùng thưởng thức ạ!',
    emptyReply: null,
    quickSuggestions: ['Xem thêm đồ uống', 'Xem món tráng miệng', 'Món bán chạy nhất'],
  },
];

const STOP_WORDS = new Set(['cho', 'toi', 'minh', 'ban', 'mon', 'nao', 'co', 'khong', 'voi', 'nhung', 'nay', 'ngon', 'nhat', 'duoc', 'nha', 'hang', 'em', 'goi', 'xem', 'can']);

function scoreForRule(item: Dish, rule: Rule) {
  const cat = normalizeText(item.category?.name);
  const name = normalizeText(item.name);
  const tag = normalizeText(item.tag);
  if (rule.excluded.length > 0 && containsAny(`${cat} ${name}`.trim(), ...rule.excluded)) return 0;
  let score = 0;
  if (containsAny(cat, ...rule.category)) score += 3;
  if (containsAny(name, ...rule.name)) score += 2;
  if (containsAny(tag, ...rule.name)) score += 1;
  if (rule.includeWaiterStation && item.station.toUpperCase() === 'WAITER') score += 2;
  return score;
}

function excludeCartItems(menu: Dish[], cart: string[] | null | undefined) {
  if (!cart || cart.length === 0) return menu;
  const names = cart.map((n) => normalizeText(n.replace(/\(x\d+\)/g, ''))).filter((s) => s.trim());
  return menu.filter((item) => {
    const n = normalizeText(item.name);
    return !names.some((c) => n.includes(c) || c.includes(n));
  });
}

const respond = (reply: string, dishes: Dish[], quickSuggestions: string[]): ChatResponse => ({
  reply,
  suggestedDishes: dishes.map(toMenuItem),
  quickSuggestions,
  actionType: 'NONE',
});

/** Stable sort helper (Array.prototype.sort is stable in Node). */
const sorted = <T>(list: T[], cmp: (a: T, b: T) => number) => [...list].sort(cmp);

export function buildFallbackResponse(req: AiChatInput, menu: Dish[]): ChatResponse {
  let pool = excludeCartItems(menu, req.cartItems);
  if (pool.length === 0) pool = menu;
  const msg = normalizeText(req.message);
  const guests = req.guestCount && req.guestCount > 0 ? req.guestCount : 2;

  const budget = extractBudget(msg);
  if (budget != null && containsAny(msg, 'duoi', 'khoang', 'tam', 'ngan sach', 'gia', 're', 'tiet kiem')) {
    const within = sorted(
      pool.filter((i) => i.price <= budget),
      (a, b) => b.price - a.price,
    ).slice(0, 4);
    if (within.length > 0) {
      return respond(
        `Dạ với mức ngân sách dưới ${Math.trunc(budget).toLocaleString('vi-VN')}₫, em chọn giúp mình các món vừa vặn và đang sẵn sàng phục vụ bên dưới nhé ạ!`,
        within,
        ['Món bán chạy nhất', 'Gợi ý đồ uống đi kèm', 'Xem món tráng miệng'],
      );
    }
  }

  for (const rule of RULES) {
    if (!containsAny(msg, ...rule.trigger)) continue;
    const matched = sorted(
      pool.map((item) => ({ item, score: scoreForRule(item, rule) })).filter((e) => e.score > 0),
      (a, b) => b.score - a.score || hotFirst(a.item, b.item),
    )
      .map((e) => e.item)
      .slice(0, 4);
    if (matched.length > 0) return respond(rule.reply, matched, rule.quickSuggestions);
    if (rule.emptyReply != null) return respond(rule.emptyReply, [], rule.quickSuggestions);
  }

  if (containsAny(msg, 'ban chay', 'ngon', 'noi bat', 'dac sac', 'set', 'nguoi', 'goi y', 'tu van')) {
    return respond(
      `Dạ với bàn ${guests} người, em gợi ý các món đặc trưng được thực khách gọi nhiều nhất hôm nay để mình dễ kết hợp nhé ạ!`,
      sorted(pool, hotFirst).slice(0, guests >= 4 ? 4 : 3),
      ['Gợi ý nước uống đi kèm', 'Có món thanh đạm không?', 'Xem món tráng miệng'],
    );
  }

  if (req.cartItems && req.cartItems.length > 0) {
    const companions = sorted(
      pool.filter(
        (i) => i.station.toUpperCase() === 'WAITER' || containsAny(categoryAndName(i), 'nuoc loc', 'nuoc ep', 'tra', 'salad', 'sup', 'trang mieng', 'flan'),
      ),
      hotFirst,
    ).slice(0, 3);
    if (companions.length > 0) {
      return respond(
        'Dạ em thấy mình đã chọn món trong giỏ rồi ạ! Em gợi ý thêm vài món ăn kèm & đồ uống để bữa ăn tròn vị hơn nhé ạ.',
        companions,
        ['Món bán chạy nhất', 'Xem món tráng miệng', 'Món ngon cho trẻ nhỏ'],
      );
    }
  }

  const tokens = msg.split(/\s+/).filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  if (tokens.length > 0) {
    const direct = sorted(
      pool.filter((i) => tokens.some((t) => categoryAndName(i).includes(t))),
      hotFirst,
    ).slice(0, 3);
    if (direct.length > 0) {
      return respond('Dạ em tìm thấy các món phù hợp nhất với yêu cầu của mình trong thực đơn hiện có bên dưới ạ!', direct, [
        'Gợi ý đồ uống đi kèm',
        'Món bán chạy nhất',
        'Xem món tráng miệng',
      ]);
    }
  }

  return respond(
    'Dạ chào quý khách! Hôm nay ROMS Bistro đang có nhiều món đặc trưng còn sẵn sàng phục vụ ngay. Mình muốn em tư vấn theo món chính, đồ uống, món thanh đạm hay theo ngân sách ạ?',
    sorted(pool, hotFirst).slice(0, 3),
    [`Gợi ý set món cho ${guests} người`, 'Món bán chạy nhất', 'Có món thanh đạm, ít dầu mỡ không?'],
  );
}
