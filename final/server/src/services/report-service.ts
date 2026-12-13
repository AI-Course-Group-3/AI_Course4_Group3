import type { Bill, DiningSession, RestaurantTable, Staff } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { addDays, fmtDDMMYYYY, fmtHHmmDDMMYYYY, shiftToVn, vnDateString, vnEndOfDay, vnStartOfDay } from '../lib/time';

// Port of ReportServiceImpl (manager reports: KPIs, hourly, payment mix, bestsellers, shifts, menu engineering, invoice audit,
// and the Excel export, which is an HTML table served as .xls exactly like before).

export const REPORT_TIMEFRAMES = ['TODAY', 'YESTERDAY', 'WEEK', 'MONTH', 'CUSTOM'] as const;
export type ReportTimeframe = (typeof REPORT_TIMEFRAMES)[number];

type Range = { startDay: string; endDay: string; start: Date; end: Date };
type BillFull = Bill & { cashier: Staff | null; session: (DiningSession & { table: RestaurantTable }) | null };

const rangeOf = (startDay: string, endDay: string): Range => ({ startDay, endDay, start: vnStartOfDay(startDay), end: vnEndOfDay(endDay) });

/** Divide with HALF_UP rounding to `scale` decimals (BigDecimal.divide). */
const div = (a: number, b: number, scale = 0) => {
  const f = 10 ** scale;
  const v = (a / b) * f;
  return (Math.sign(v) * Math.round(Math.abs(v) + 1e-9)) / f;
};

export function calculateTimeRange(timeframe: ReportTimeframe, startDate?: string, endDate?: string): Range {
  const today = vnDateString();
  switch (timeframe) {
    case 'YESTERDAY': {
      const y = addDays(today, -1);
      return rangeOf(y, y);
    }
    case 'WEEK':
      return rangeOf(addDays(today, -6), today);
    case 'MONTH':
      return rangeOf(`${today.slice(0, 8)}01`, today);
    case 'CUSTOM':
      return rangeOf(startDate ?? today, endDate ?? today);
    default:
      return rangeOf(today, today);
  }
}

function previousRange(current: Range): Range {
  const days = Math.round((vnStartOfDay(current.endDay).getTime() - vnStartOfDay(current.startDay).getTime()) / 86_400_000) + 1;
  const prevEnd = addDays(current.startDay, -1);
  return rangeOf(addDays(prevEnd, -(days - 1)), prevEnd);
}

const paidBillsBetween = (r: Range) =>
  prisma.bill.findMany({
    where: { status: 'PAID', paymentTime: { gte: r.start, lte: r.end } },
    include: { cashier: true, session: { include: { table: true } } },
    orderBy: { id: 'asc' },
  });

function formatTrend(current: number, previous: number) {
  if (!previous) return '+100%';
  const pct = div((current - previous) * 100, previous, 1);
  return pct >= 0 ? `+${pct.toFixed(1)}%` : `${pct.toFixed(1)}%`;
}

type SalesRow = { dishId: number; dishName: string; categoryName: string; sold: number; revenue: number; costPrice: number; price: number; totalCost: number };

/** findTopSellingMenuItems / findMenuItemSalesAndCost: non-cancelled items of sessions with a PAID bill in range. */
async function salesRows(r: Range): Promise<SalesRow[]> {
  const items = await prisma.orderItem.findMany({
    where: { status: { not: 'CANCELLED' }, order: { session: { bill: { status: 'PAID', paymentTime: { gte: r.start, lte: r.end } } } } },
    include: { menuItem: { include: { category: true } } },
  });
  const map = new Map<number, SalesRow>();
  for (const it of items) {
    const m = it.menuItem;
    const row = map.get(m.id) ?? {
      dishId: m.id,
      dishName: m.name,
      categoryName: m.category.name,
      sold: 0,
      revenue: 0,
      costPrice: m.costPrice ?? 0,
      price: m.price,
      totalCost: 0,
    };
    row.sold += it.quantity;
    row.revenue += it.subtotal;
    row.totalCost += it.quantity * (m.costPrice ?? 0);
    map.set(m.id, row);
  }
  return [...map.values()];
}

// The old service returned these sample dishes when nothing was sold yet (kept for parity; see docs/PORTING.md).
const SAMPLE_BESTSELLERS = [
  { id: 1, rank: 1, name: 'Phở Bò Tái Nạm Đặc Biệt', category: 'Món Chính', sold: 148, revenue: 8140000, trend: '+18%' },
  { id: 2, rank: 2, name: 'Cơm Tấm Sườn Bì Chả', category: 'Món Chính', sold: 126, revenue: 6930000, trend: '+15%' },
  { id: 3, rank: 3, name: 'Trà Đào Cam Sả Tươi', category: 'Đồ Uống', sold: 162, revenue: 5184000, trend: '+25%' },
  { id: 4, rank: 4, name: 'Lẩu Thái Hải Sản Chua Cay', category: 'Món Lẩu', sold: 45, revenue: 8775000, trend: '+12%' },
  { id: 5, rank: 5, name: 'Bò Bít Tết Sốt Tiêu Đen', category: 'Món Chính', sold: 42, revenue: 6090000, trend: '+8%' },
];

async function bestsellers(r: Range, limit: number) {
  const rows = (await salesRows(r)).sort((a, b) => b.sold - a.sold).slice(0, Math.max(0, limit));
  if (rows.length === 0) return SAMPLE_BESTSELLERS.map((s) => ({ ...s }));
  return rows.map((row, i) => ({
    id: row.dishId,
    rank: i + 1,
    name: row.dishName,
    category: row.categoryName,
    sold: row.sold,
    revenue: row.revenue,
    trend: `+${10 + (limit - (i + 1)) * 4}%`,
  }));
}

export async function getTopBestsellers(timeframe: ReportTimeframe, limit: number, startDate?: string, endDate?: string) {
  return bestsellers(calculateTimeRange(timeframe, startDate, endDate), limit);
}

const vnHourMinute = (d: Date) => {
  const v = shiftToVn(d);
  return { hour: v.getUTCHours(), minute: v.getUTCMinutes() };
};

const SLOTS = ['10:00 - 11:00', '11:00 - 12:00', '12:00 - 13:00', '13:00 - 14:00', '14:00 - 17:00', '17:00 - 18:00', '18:00 - 19:30', '19:30 - 21:00', '21:00 - 22:30'];
function slotOf(d: Date) {
  const { hour, minute } = vnHourMinute(d);
  if (hour === 10) return SLOTS[0];
  if (hour === 11) return SLOTS[1];
  if (hour === 12) return SLOTS[2];
  if (hour === 13) return SLOTS[3];
  if (hour >= 14 && hour < 17) return SLOTS[4];
  if (hour === 17) return SLOTS[5];
  if (hour === 18 || (hour === 19 && minute < 30)) return SLOTS[6];
  if ((hour === 19 && minute >= 30) || hour === 20) return SLOTS[7];
  if (hour >= 21) return SLOTS[8];
  return SLOTS[1];
}

function hourlyBreakdown(bills: Bill[]) {
  const revenue = new Map(SLOTS.map((s) => [s, 0]));
  const tables = new Map(SLOTS.map((s) => [s, 0]));
  for (const b of bills) {
    if (!b.paymentTime) continue;
    const s = slotOf(b.paymentTime);
    revenue.set(s, revenue.get(s)! + b.finalAmount);
    tables.set(s, tables.get(s)! + 1);
  }
  const max = Math.max(0, ...revenue.values());
  return SLOTS.map((s) => ({
    hour: s,
    orders: tables.get(s)! * 2,
    tables: tables.get(s)!,
    revenue: revenue.get(s)!,
    pct: max > 0 ? div(revenue.get(s)! * 100, max) : 0,
  }));
}

function paymentMethods(bills: Bill[], totalRevenue: number) {
  const sums = { CASH: 0, BANK_TRANSFER: 0, CARD: 0 };
  const counts = { CASH: 0, BANK_TRANSFER: 0, CARD: 0 };
  for (const b of bills) {
    const m = b.paymentMethod === 'CASH' || b.paymentMethod === 'CARD' ? b.paymentMethod : 'BANK_TRANSFER';
    sums[m] += b.finalAmount;
    counts[m]++;
  }
  let cashPct = 0;
  let transferPct = 0;
  let cardPct = 0;
  if (totalRevenue > 0) {
    transferPct = div(sums.BANK_TRANSFER * 100, totalRevenue);
    cashPct = div(sums.CASH * 100, totalRevenue);
    cardPct = Math.max(0, 100 - transferPct - cashPct);
  }
  return [
    { method: 'BANK_TRANSFER', label: 'Chuyển khoản VietQR', totalAmount: sums.BANK_TRANSFER, percentage: transferPct, billCount: counts.BANK_TRANSFER },
    { method: 'CASH', label: 'Tiền mặt tại quầy', totalAmount: sums.CASH, percentage: cashPct, billCount: counts.CASH },
    { method: 'CARD', label: 'Thẻ POS / Thẻ tín dụng', totalAmount: sums.CARD, percentage: cardPct, billCount: counts.CARD },
  ];
}

function shiftBreakdown(bills: Bill[]) {
  const acc = () => ({ revenue: 0, cash: 0, bank: 0, card: 0, bills: 0 });
  const morning = acc();
  const evening = acc();
  for (const b of bills) {
    if (!b.paymentTime) continue;
    const { hour } = vnHourMinute(b.paymentTime);
    const target = hour >= 6 && hour < 14 ? morning : evening;
    target.bills++;
    target.revenue += b.finalAmount;
    if (b.paymentMethod === 'CASH') target.cash += b.finalAmount;
    else if (b.paymentMethod === 'BANK_TRANSFER') target.bank += b.finalAmount;
    else if (b.paymentMethod === 'CARD') target.card += b.finalAmount;
  }
  const total = morning.revenue + evening.revenue;
  const morningPct = total > 0 ? div(morning.revenue * 100, total) : 0;
  const row = (shiftType: string, shiftName: string, a: ReturnType<typeof acc>, guestsPerTable: number, percentage: number) => ({
    shiftType,
    shiftName,
    billsCount: a.bills,
    revenue: a.revenue,
    cashRevenue: a.cash,
    bankRevenue: a.bank,
    cardRevenue: a.card,
    tablesServed: a.bills,
    guestsServed: a.bills * guestsPerTable,
    percentage,
  });
  return [
    row('MORNING', 'Ca Sáng (06:00 - 14:00)', morning, 2, morningPct),
    row('EVENING', 'Ca Tối (14:00 - 22:00)', evening, 3, Math.max(0, 100 - morningPct)),
  ];
}

function menuEngineering(rows: SalesRow[]) {
  const items = rows
    .sort((a, b) => b.revenue - a.revenue)
    .filter((r) => r.sold > 0)
    .map((r) => {
      const marginPerItem = Math.max(0, r.price - r.costPrice);
      const marginPercent = r.price > 0 ? div(marginPerItem * 100, r.price, 1) : 0;
      return {
        dishId: r.dishId,
        dishName: r.dishName,
        categoryName: r.categoryName,
        price: r.price,
        costPrice: r.costPrice,
        marginPerItem,
        marginPercent,
        totalSold: r.sold,
        totalRevenue: r.revenue,
        totalGrossProfit: r.revenue - r.totalCost,
        classification: '',
        classificationLabel: '',
        recommendation: '',
      };
    });
  if (items.length === 0) return [];
  const avgSold = items.reduce((a, i) => a + i.totalSold, 0) / items.length;
  const avgMargin = items.reduce((a, i) => a + i.marginPercent, 0) / items.length;
  for (const item of items) {
    const popular = item.totalSold >= avgSold;
    const profitable = item.marginPercent >= avgMargin;
    if (popular && profitable) {
      item.classification = 'STAR';
      item.classificationLabel = '🌟 Ngôi Sao';
      item.recommendation = 'Món chủ lực: Duy trì công thức và định vị nổi bật trên thực đơn.';
    } else if (popular) {
      item.classification = 'PLOWHORSE';
      item.classificationLabel = '🐴 Ngựa Cày';
      item.recommendation = 'Bán rất chạy nhưng lãi mỏng: Đàm phán giảm giá nguyên liệu hoặc tăng giá nhẹ.';
    } else if (profitable) {
      item.classification = 'PUZZLE';
      item.classificationLabel = '🧩 Câu Đố';
      item.recommendation = 'Biên lãi rất cao: Cần nhân viên phục vụ chủ động gợi ý (upsell) cho khách.';
    } else {
      item.classification = 'DOG';
      item.classificationLabel = '🐕 Kém Hiệu Quả';
      item.recommendation = 'Vừa bán chậm vừa lãi thấp: Cân nhắc đổi mới hình ảnh hoặc thay thế khỏi thực đơn.';
    }
  }
  return items;
}

const AUDIT_METHOD_LABEL: Record<string, string> = { CASH: 'Tiền mặt tại quầy', BANK_TRANSFER: 'Chuyển khoản VietQR', CARD: 'Thẻ POS' };

function invoiceAudit(bills: BillFull[]) {
  // Newest first: the page says "hóa đơn thanh toán gần nhất" (the old service returned the oldest 50).
  const newest = [...bills].sort((a, b) => (b.paymentTime?.getTime() ?? 0) - (a.paymentTime?.getTime() ?? 0));
  return newest.slice(0, 50).map((b) => ({
    id: b.id,
    billCode: b.billCode,
    paymentTime: b.paymentTime ? fmtHHmmDDMMYYYY(b.paymentTime) : '--:--',
    tableName: b.session?.table ? b.session.table.name : 'Mang Về',
    zoneName: b.session?.table ? b.session.table.zone : 'Quầy Thu Ngân',
    cashierName: b.cashier?.fullName ?? 'Thu Ngân POS',
    subtotal: b.subtotal ?? 0,
    discountAmount: b.discountAmount ?? 0,
    taxAmount: b.taxAmount ?? 0,
    finalAmount: b.finalAmount ?? 0,
    paymentMethod: b.paymentMethod ?? 'CASH',
    paymentMethodLabel: AUDIT_METHOD_LABEL[b.paymentMethod ?? ''] ?? b.paymentMethod,
    note: b.note,
    itemsCount: 3,
  }));
}

export async function getReportSummary(timeframe: ReportTimeframe, startDate?: string, endDate?: string) {
  const current = calculateTimeRange(timeframe, startDate, endDate);
  const previous = previousRange(current);
  const currentBills = await paidBillsBetween(current);
  const previousBills = await paidBillsBetween(previous);
  const sessions = await prisma.diningSession.findMany({ where: { status: 'COMPLETED', endTime: { gte: current.start, lte: current.end } } });
  const rows = await salesRows(current);

  const totalRevenue = currentBills.reduce((a, b) => a + b.finalAmount, 0);
  const prevRevenue = previousBills.reduce((a, b) => a + b.finalAmount, 0);
  const totalTables = sessions.length > 0 ? sessions.length : currentBills.length;
  let totalGuests = sessions.reduce((a, s) => a + (s.guestCount ?? 2), 0);
  if (totalGuests === 0 && totalTables > 0) totalGuests = totalTables * 2;
  const aov = totalTables > 0 ? div(totalRevenue, totalTables) : 0;
  const prevAov = previousBills.length > 0 ? div(prevRevenue, previousBills.length) : 0;
  const totalCost = rows.reduce((a, r) => a + r.totalCost, 0);
  const grossProfit = Math.max(0, totalRevenue - totalCost);
  const kpi = {
    totalRevenue,
    revenueTrend: formatTrend(totalRevenue, prevRevenue),
    totalTables,
    totalGuests,
    averageOrderValue: aov,
    aovTrend: formatTrend(aov, prevAov),
    totalBills: currentBills.length,
    totalCost,
    grossProfit,
    grossMarginPercent: totalRevenue > 0 ? div(grossProfit * 100, totalRevenue, 1) : 0,
    totalDiscounts: currentBills.reduce((a, b) => a + (b.discountAmount ?? 0), 0),
  };
  const hourlyData = hourlyBreakdown(currentBills);
  const peak = hourlyData.reduce<(typeof hourlyData)[number] | null>((best, h) => (best == null || h.revenue > best.revenue ? h : best), null);
  return {
    timeframe,
    startDate: fmtDDMMYYYY(current.start),
    endDate: fmtDDMMYYYY(current.end),
    kpi,
    hourlyData,
    peakHourLabel: peak && peak.revenue > 0 ? peak.hour : 'Chưa có dữ liệu',
    peakHourRevenue: peak?.revenue ?? 0,
    paymentMethods: paymentMethods(currentBills, totalRevenue),
    bestsellers: await bestsellers(current, 5),
    shiftBreakdown: shiftBreakdown(currentBills),
    menuEngineering: menuEngineering(rows),
    invoiceAudit: invoiceAudit(currentBills),
  };
}

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
const nf = (n: number | null | undefined) => (n ?? 0).toLocaleString('vi-VN');

/** Excel-compatible HTML workbook (.xls), same layout as the old export. */
export async function exportReportExcel(timeframe: ReportTimeframe, startDate?: string, endDate?: string): Promise<Buffer> {
  const s = await getReportSummary(timeframe, startDate, endDate);
  const k = s.kpi;
  const out: string[] = [];
  out.push(
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">\n<head>\n',
    '<meta http-equiv="content-type" content="application/vnd.ms-excel; charset=UTF-8">\n<meta charset="UTF-8">\n',
    '<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>BaoCaoDoanhThu_ROMS</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->\n',
    `<style>
  body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; font-size: 11pt; color: #1F1B1A; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 20px; }
  .banner { background-color: #9D4124; color: #FFFFFF; font-size: 16pt; font-weight: bold; text-align: center; height: 42px; vertical-align: middle; }
  .meta { font-size: 10pt; color: #56423D; font-style: italic; text-align: center; height: 24px; }
  .sec-title { background-color: #56423D; color: #FFFFFF; font-size: 12pt; font-weight: bold; padding: 6px 10px; height: 30px; vertical-align: middle; }
  .th-header { background-color: #EFEBE9; color: #3E2723; font-weight: bold; text-align: center; border: 1px solid #D7CCC8; height: 28px; vertical-align: middle; }
  .th-accent { background-color: #9D4124; color: #FFFFFF; font-weight: bold; text-align: center; border: 1px solid #7D311A; height: 28px; vertical-align: middle; }
  td { border: 1px solid #E0E0E0; padding: 6px 10px; vertical-align: middle; }
  .td-left { text-align: left; }
  .td-center { text-align: center; }
  .td-right { text-align: right; mso-number-format:"\\#\\,\\#\\#0"; }
  .td-money { text-align: right; font-weight: bold; color: #9D4124; mso-number-format:"\\#\\,\\#\\#0\\ \\"₫\\""; }
  .row-even { background-color: #FAF7F5; }
  .row-hl { background-color: #FFF3E0; font-weight: bold; }
  .row-total { background-color: #FFECB3; font-weight: bold; border-top: 2px solid #FFA000; }
</style>\n</head>\n<body>\n`,
  );
  out.push(
    '<table>\n  <tr><th colspan="6" class="banner">HỆ THỐNG QUẢN LÝ NHÀ HÀNG ROMS - BÁO CÁO DOANH THU &amp; VẬN HÀNH</th></tr>\n',
    `  <tr><td colspan="6" class="meta">Kỳ báo cáo: <b>${timeframe}</b> (Từ ${s.startDate} đến ${s.endDate}) | Ngày xuất: ${vnDateString()}</td></tr>\n</table>\n`,
  );
  out.push(
    '<table>\n  <tr><th colspan="4" class="sec-title">1. CÁC CHỈ SỐ HOẠT ĐỘNG CHÍNH &amp; LỢI NHUẬN GỘP (FINANCIAL &amp; KPIs)</th></tr>\n',
    '  <tr><th class="th-header">Chỉ Số Đánh Giá</th><th class="th-header">Giá Trị Thực Tế</th><th class="th-header">Đơn Vị</th><th class="th-header">Xu Hướng / Tỷ Lệ</th></tr>\n',
    `  <tr class="row-hl"><td class="td-left">Tổng Doanh Thu Thuần (Net Revenue)</td><td class="td-money">${nf(k.totalRevenue)} ₫</td><td class="td-center">VNĐ</td><td class="td-center">${k.revenueTrend}</td></tr>\n`,
    `  <tr><td class="td-left">Tổng Giá Vốn Hàng Bán (COGS)</td><td class="td-right">${nf(k.totalCost)} ₫</td><td class="td-center">VNĐ</td><td class="td-center">Giá vốn nguyên liệu</td></tr>\n`,
    `  <tr class="row-hl"><td class="td-left"><b>Lợi Nhuận Gộp Thực Tế (Gross Profit)</b></td><td class="td-money"><b>${nf(k.grossProfit)} ₫</b></td><td class="td-center">VNĐ</td><td class="td-center"><b>${k.grossMarginPercent.toFixed(1)}% Margin</b></td></tr>\n`,
    `  <tr><td class="td-left">Tổng Tiền Giảm Giá / Chiết Khấu</td><td class="td-right">${nf(k.totalDiscounts)} ₫</td><td class="td-center">VNĐ</td><td class="td-center">Khuyến mãi</td></tr>\n`,
    `  <tr class="row-even"><td class="td-left">Tổng Lượt Bàn Hoàn Tất Phục Vụ</td><td class="td-right">${k.totalTables}</td><td class="td-center">Bàn</td><td class="td-center">-</td></tr>\n`,
    `  <tr><td class="td-left">Tổng Lượt Khách Hàng</td><td class="td-right">${k.totalGuests}</td><td class="td-center">Khách</td><td class="td-center">-</td></tr>\n`,
    `  <tr class="row-even"><td class="td-left">Giá Trị Trung Bình Mỗi Bàn (AOV)</td><td class="td-money">${nf(k.averageOrderValue)} ₫</td><td class="td-center">VNĐ/bàn</td><td class="td-center">${k.aovTrend}</td></tr>\n</table>\n`,
  );
  out.push(
    '<table>\n  <tr><th colspan="6" class="sec-title">2. ĐỐI SOÁT DOANH THU THEO CA TRỰC (SHIFT BREAKDOWN)</th></tr>\n',
    '  <tr><th class="th-header">Ca Trực</th><th class="th-header">Số Hóa Đơn</th><th class="th-header">Tiền Mặt (CASH)</th><th class="th-header">Chuyển Khoản (VietQR)</th><th class="th-header">Tổng Doanh Thu</th><th class="th-header">Tỷ Trọng (%)</th></tr>\n',
  );
  for (const sh of s.shiftBreakdown) {
    out.push(
      `  <tr><td class="td-left"><b>${sh.shiftName}</b></td><td class="td-right">${sh.billsCount}</td><td class="td-right">${nf(sh.cashRevenue)} ₫</td><td class="td-right">${nf(sh.bankRevenue)} ₫</td><td class="td-money">${nf(sh.revenue)} ₫</td><td class="td-center">${sh.percentage}%</td></tr>\n`,
    );
  }
  out.push('</table>\n');
  if (s.menuEngineering.length > 0) {
    out.push(
      '<table>\n  <tr><th colspan="8" class="sec-title">3. MA TRẬN KỸ THUẬT THỰC ĐƠN (MENU ENGINEERING / BCG MATRIX)</th></tr>\n',
      '  <tr><th class="th-header">Tên Món Ăn</th><th class="th-header">Danh Mục</th><th class="th-header">Giá Bán</th><th class="th-header">Giá Vốn</th><th class="th-header">Số Lượng Bán</th><th class="th-header">Lợi Nhuận Gộp</th><th class="th-header">Phân Loại</th><th class="th-header">Đề Xuất Chiến Lược</th></tr>\n',
    );
    for (const it of s.menuEngineering) {
      out.push(
        `  <tr${it.classification === 'STAR' ? ' class="row-hl"' : ''}><td class="td-left"><b>${esc(it.dishName)}</b></td><td class="td-left">${esc(it.categoryName)}</td><td class="td-right">${nf(it.price)} ₫</td><td class="td-right">${nf(it.costPrice)} ₫</td><td class="td-center"><b>${it.totalSold}</b></td><td class="td-money">${nf(it.totalGrossProfit)} ₫</td><td class="td-center"><b>${it.classificationLabel}</b></td><td class="td-left">${it.recommendation}</td></tr>\n`,
      );
    }
    out.push('</table>\n');
  }
  out.push(
    '<table>\n  <tr><th colspan="5" class="sec-title">4. CƠ CẤU PHƯƠNG THỨC THANH TOÁN (PAYMENT METHODS)</th></tr>\n',
    '  <tr><th class="th-header">STT</th><th class="th-header">Phương Thức Thanh Toán</th><th class="th-header">Số Lượng Hóa Đơn</th><th class="th-header">Tổng Số Tiền (VNĐ)</th><th class="th-header">Tỷ Trọng (%)</th></tr>\n',
  );
  let totalBills = 0;
  let totalAmount = 0;
  s.paymentMethods.forEach((pm, i) => {
    totalBills += pm.billCount;
    totalAmount += pm.totalAmount;
    out.push(
      `  <tr${(i + 1) % 2 === 0 ? ' class="row-even"' : ''}><td class="td-center">${i + 1}</td><td class="td-left">${pm.label}</td><td class="td-right">${pm.billCount}</td><td class="td-money">${nf(pm.totalAmount)} ₫</td><td class="td-center">${pm.percentage}%</td></tr>\n`,
    );
  });
  out.push(
    `  <tr class="row-total"><td></td><td class="td-left">TỔNG CỘNG</td><td class="td-right">${totalBills}</td><td class="td-money">${nf(totalAmount)} ₫</td><td class="td-center">100%</td></tr>\n</table>\n`,
  );
  out.push(
    '<table>\n  <tr><th colspan="6" class="sec-title">5. TOP MÓN ĂN BÁN CHẠY NHẤT (BESTSELLER DISHES)</th></tr>\n',
    '  <tr><th class="th-accent">Hạng</th><th class="th-accent">Tên Món Ăn</th><th class="th-accent">Danh Mục</th><th class="th-accent">Số Lượng Bán</th><th class="th-accent">Doanh Thu Món (VNĐ)</th><th class="th-accent">Xu Hướng</th></tr>\n',
  );
  for (const d of s.bestsellers) {
    out.push(
      `  <tr${d.rank <= 3 ? ' class="row-hl"' : ''}><td class="td-center"><b>#${d.rank}</b></td><td class="td-left"><b>${esc(d.name)}</b></td><td class="td-left">${esc(d.category)}</td><td class="td-right">${d.sold}</td><td class="td-money">${nf(d.revenue)} ₫</td><td class="td-center">${d.trend}</td></tr>\n`,
    );
  }
  out.push('</table>\n');
  out.push(
    '<table>\n  <tr><th colspan="4" class="sec-title">6. PHÂN TÍCH DOANH THU THEO KHUNG GIỜ (HOURLY TIMELINE)</th></tr>\n',
    '  <tr><th class="th-header">Khung Giờ Hoạt Động</th><th class="th-header">Doanh Thu (VNĐ)</th><th class="th-header">Tỷ Lệ Giờ Đỉnh</th><th class="th-header">Ghi Chú</th></tr>\n',
  );
  for (const h of s.hourlyData) {
    const peak = h.pct === 100 && h.revenue > 0;
    out.push(
      `  <tr><td class="td-center">${h.hour}</td><td class="td-money">${nf(h.revenue)} ₫</td><td class="td-center">${h.pct}%</td><td class="td-center">${peak ? '<b style="color:#BA1A1A;">GIỜ CAO ĐIỂM (PEAK)</b>' : 'Bình thường'}</td></tr>\n`,
    );
  }
  out.push('</table>\n');
  if (s.invoiceAudit.length > 0) {
    out.push(
      '<table>\n  <tr><th colspan="8" class="sec-title">7. SỔ KÊ CHI TIẾT HÓA ĐƠN BÁN HÀNG (INVOICE AUDIT)</th></tr>\n',
      '  <tr><th class="th-header">Mã Hóa Đơn</th><th class="th-header">Thời Gian</th><th class="th-header">Bàn Ăn</th><th class="th-header">Thu Ngân</th><th class="th-header">Tiền Hàng</th><th class="th-header">Giảm Giá</th><th class="th-header">Thực Thu</th><th class="th-header">Hình Thức</th></tr>\n',
    );
    for (const inv of s.invoiceAudit) {
      out.push(
        `  <tr><td class="td-center"><b>${esc(inv.billCode)}</b></td><td class="td-center">${inv.paymentTime}</td><td class="td-left">${esc(inv.tableName)}</td><td class="td-left">${esc(inv.cashierName)}</td><td class="td-right">${nf(inv.subtotal)} ₫</td><td class="td-right">${nf(inv.discountAmount)} ₫</td><td class="td-money">${nf(inv.finalAmount)} ₫</td><td class="td-center">${inv.paymentMethodLabel}</td></tr>\n`,
      );
    }
    out.push('</table>\n');
  }
  out.push(
    '<br/>\n<table>\n  <tr><td colspan="3" style="border:none; text-align:center;"><b>Người Lập Báo Cáo</b><br/><br/><br/><br/>(Ký và ghi rõ họ tên)</td><td colspan="3" style="border:none; text-align:center;"><b>Quản Lý Nhà Hàng</b><br/><br/><br/><br/>(Ký và đóng dấu)</td></tr>\n</table>\n',
    '</body>\n</html>',
  );
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(out.join(''), 'utf8')]);
}
