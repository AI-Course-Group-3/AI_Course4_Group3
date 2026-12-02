# ROMS – bản final (preview)

ROMS (Restaurant Ordering Management System): khách gọi món tại bàn bằng mã QR; bếp, phục vụ, thu ngân và quản lý vận hành luồng đơn theo thời gian thực.

Đây là **bản final chạy trên stack mới của môn học**, giữ nguyên giao diện và nghiệp vụ của bản cũ (`legacy/`), chỉ đổi stack:

| | Bản cũ (`legacy/`) | Bản final (`final/`) |
|---|---|---|
| Frontend | React + JavaScript (Vite) | React 18 + **TypeScript** (Vite) |
| Backend | Spring Boot (Java 21) | **Node.js 22 + Express 4 + TypeScript (strict)** |
| Database | MySQL + JPA | **Prisma ORM + SQLite** |
| Validation | Bean Validation | **zod** |
| Realtime | Spring STOMP simple broker | Broker STOMP 1.2 tối giản trên `ws` (cùng endpoint `/ws-roms-native`) |
| Test | JUnit | **vitest + supertest** |

Thư mục này tách riêng, **không đụng tới** repo Lab 03 (`client/`, `server/` ở thư mục gốc) để các lab sau làm tiếp bình thường.

## Chạy thử (lần đầu)

Yêu cầu: Node.js ≥ 20.12 (khuyên dùng 22).

```bash
cd final
npm install
cp .env.example .env
# Mở .env, điền JWT_SECRET (ít nhất 16 ký tự). Tạo nhanh:
#   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm run db:deploy        # tạo server/prisma/dev.db từ migration
npm run db:seed          # dữ liệu mẫu: 15 món, 12 bàn, 3 khu vực, 4 nhân viên
npm run dev              # server http://localhost:3000 + client http://localhost:5173
```

Mở http://localhost:5173.

### Tài khoản demo (PIN `123456`)

| Vai trò | Mã NV | Trang sau khi đăng nhập |
|---|---|---|
| Quản lý | `MGR-001` | `/admin/reports`, `/admin/tables`, `/admin/menu`, `/admin/staff` |
| Phục vụ | `EMP-001` | `/waiter/floor-plan` |
| Bếp | `KDS-001` | `/kitchen/kds` |
| Thu ngân | `CSH-001` | `/pos/checkout` |

Giống bản cũ: nhân viên (trừ Quản lý) **chỉ đăng nhập được trong ca** (Ca Sáng 06:00–14:00, Ca Tối 14:00–22:00, giờ Việt Nam, cho phép sớm 15 phút). Seed đã xếp cả 2 ca cho 7 ngày tới. Ngoài giờ đó, dùng `MGR-001`.

### Thử luồng khách gọi món

1. Đăng nhập `EMP-001` → mở một bàn (Mở bàn).
2. Đăng nhập `MGR-001` → Sơ Đồ Bàn → tải/xem mã QR của bàn đó, hoặc mở link QR trực tiếp: `http://localhost:5173/dining/welcome?table=<id>&token=<qrToken>`.
3. Khách gọi món → bếp (`KDS-001`) nhận đơn realtime → phục vụ bưng món → thu ngân (`CSH-001`) thanh toán.

## Chế độ demo (không cần khóa thật)

| Tính năng | Khi để trống trong `.env` |
|---|---|
| PayOS (`PAYOS_*`) | Server tự tạo mã VietQR chuẩn EMV; thu ngân/quản lý bấm xác nhận qua `POST /api/payment/payos/demo-confirm/:orderCode` |
| Gemini (`GEMINI_API_KEY`) | Chatbot trả lời bằng bộ luật dựng sẵn (giống fallback của bản cũ) |
| SMTP (`MAIL_*`) | Mã OTP đặt lại PIN Quản lý được in ra log server |

## Lệnh

```bash
npm run dev          # server + client
npm run build        # build server (tsc) + client (vite)
npm start            # chạy bản build: server phục vụ luôn client tại http://localhost:3000
npm test             # vitest + supertest (dùng DB riêng server/prisma/test.db)
npm run typecheck    # tsc cho server và client
npm run lint         # ESLint
npm run db:migrate -- --name <ten>   # thêm migration khi đổi schema
```

## Cấu trúc

```
final/
├─ client/                 React + TS (giao diện bản cũ, chuyển sang TypeScript)
│  └─ src/{pages,components,api,context,routes,utils}
├─ server/
│  ├─ prisma/              schema.prisma, migrations/, seed.ts
│  ├─ src/
│  │  ├─ routes/           một router cho mỗi nhóm API (Express chỉ ở đây)
│  │  ├─ services/         nghiệp vụ + Prisma (không dùng đối tượng Express)
│  │  ├─ schemas/          zod
│  │  ├─ middleware/       auth (JWT), error handler, rate limit, trace id
│  │  ├─ realtime/         broker STOMP + các sự kiện realtime
│  │  └─ lib/              env, prisma, thời gian VN, JSON, lỗi
│  └─ tests/               vitest + supertest
└─ docs/PORTING.md         những gì khác bản cũ và các chỗ phải đoán
```

Xem [docs/PORTING.md](docs/PORTING.md) cho danh sách khác biệt và việc nên làm tiếp.
