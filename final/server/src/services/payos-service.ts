import { createHmac, randomInt } from 'node:crypto';
import type { Bill } from '@prisma/client';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { AppError, NotFoundError } from '../lib/errors';
import { fmtYYYYMMDD, shiftToVn } from '../lib/time';
import * as realtime from '../realtime/realtime-service';
import type { CreatePayOsInput } from '../schemas/payment';
import { findActiveSession, findSessionOrders } from './dining-helpers';

// Port of PayOsServiceImpl. Keys come from env (never hard-coded).
// Demo mode (PAYOS_* keys empty): the server builds a standard VietQR (NAPAS 247) payload locally,
// and a cashier / manager can confirm the transfer by hand with POST /api/payment/payos/demo-confirm/:orderCode.

export const isPayOsConfigured = () => !!(env.PAYOS_CLIENT_ID && env.PAYOS_API_KEY && env.PAYOS_CHECKSUM_KEY);

const hmacSha256 = (key: string, data: string) => createHmac('sha256', key).update(data, 'utf8').digest('hex');

const newBillCode = () => {
  const hms = shiftToVn(new Date()).toISOString().slice(11, 19).replace(/:/g, '');
  return `BILL-${fmtYYYYMMDD(new Date())}-${hms}-${randomInt(100, 1000)}`;
};

// ---- VietQR (EMVCo) payload for demo mode ----
const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;
function crc16(data: string) {
  let crc = 0xffff;
  for (const byte of Buffer.from(data, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
export function buildVietQrPayload(bankBin: string, accountNumber: string, amount: number, description: string) {
  const merchant = tlv('00', 'A000000727') + tlv('01', tlv('00', bankBin) + tlv('01', accountNumber)) + tlv('02', 'QRIBFTTA');
  const body =
    tlv('00', '01') + tlv('01', '12') + tlv('38', merchant) + tlv('53', '704') + tlv('54', String(amount)) + tlv('58', 'VN') + tlv('62', tlv('08', description)) + '6304';
  return body + crc16(body);
}

function extractAccountNumberFromQr(qr: string | null, fallback: string) {
  if (!qr) return fallback;
  const m = /0006\d{6}01(\d{2})([A-Za-z0-9]+)0208/.exec(qr);
  if (m) {
    const len = parseInt(m[1], 10);
    if (m[2].length >= len) return m[2].slice(0, len);
  }
  return fallback;
}

export async function createPaymentLink(tableId: number, input: CreatePayOsInput, cashierUsername: string | null) {
  const table = await prisma.restaurantTable.findUnique({ where: { id: tableId } });
  if (!table) throw new NotFoundError(`Bàn không tồn tại: ${tableId}`);
  const session = await findActiveSession(tableId);
  if (!session) throw new AppError('Bàn không có phiên ăn đang hoạt động để thanh toán!', 400);
  const existing = await prisma.bill.findUnique({ where: { sessionId: session.id } });
  if (existing && existing.status === 'PAID') throw new AppError('Hóa đơn cho phiên ăn này đã được thanh toán hoàn tất!', 409);

  let subtotal = 0;
  let unserved = 0;
  for (const order of await findSessionOrders(session.id)) {
    if (order.status === 'CANCELLED') continue;
    for (const item of order.items) {
      if (item.status === 'CANCELLED') continue;
      if (item.status === 'PENDING' || item.status === 'COOKING') unserved += item.quantity ?? 1;
      subtotal += item.subtotal;
    }
  }
  if (subtotal <= 0) throw new AppError('Bàn chưa có món ăn hợp lệ để thanh toán!', 400);
  if (unserved > 0 && input.forceCheckout !== true) {
    throw new AppError(
      `Bàn còn ${unserved} phần món đang chế biến / chờ bếp phục vụ! Vui lòng kiểm tra với Bếp hoặc xác nhận đồng ý thanh toán trước.`,
      400,
    );
  }
  const finalAmount = subtotal;
  const cashier = cashierUsername ? await prisma.staff.findUnique({ where: { username: cashierUsername } }) : null;

  const canReuse =
    existing &&
    existing.status === 'UNPAID' &&
    existing.payosOrderCode != null &&
    existing.payosQrCode != null &&
    existing.payosQrCode.includes(String(existing.payosOrderCode)) &&
    existing.finalAmount === finalAmount;
  if (canReuse && existing) {
    return {
      orderCode: Number(existing.payosOrderCode),
      amount: existing.finalAmount,
      description: String(existing.payosOrderCode),
      qrCode: existing.payosQrCode,
      checkoutUrl: existing.payosPaymentLinkId ? `https://pay.payos.vn/web/${existing.payosPaymentLinkId}` : null,
      paymentLinkId: existing.payosPaymentLinkId,
      status: 'PENDING',
      accountNumber: extractAccountNumberFromQr(existing.payosQrCode, env.PAYOS_ACCOUNT_NUMBER),
      accountName: env.PAYOS_ACCOUNT_NAME,
      bankName: env.PAYOS_BANK_NAME,
      bankBin: env.PAYOS_BANK_BIN,
      billCode: existing.billCode,
      tableId: table.id,
      tableNumber: table.tableNumber,
    };
  }

  const orderCode = (Date.now() % 9_000_000_000) + 1_000_000_000;
  const description = String(orderCode);
  const data = {
    sessionId: session.id,
    cashierId: cashier?.id ?? null,
    subtotal,
    taxAmount: 0,
    discountAmount: 0,
    finalAmount,
    paymentMethod: 'BANK_TRANSFER',
    status: 'UNPAID',
    payosOrderCode: BigInt(orderCode),
    note: input.note ?? null,
  };
  let bill: Bill = existing
    ? await prisma.bill.update({ where: { id: existing.id }, data: { ...data, billCode: existing.billCode || newBillCode() } })
    : await prisma.bill.create({ data: { ...data, billCode: newBillCode() } });

  const base = {
    orderCode,
    amount: finalAmount,
    description,
    status: 'PENDING',
    bankName: env.PAYOS_BANK_NAME,
    billCode: bill.billCode,
    tableId: table.id,
    tableNumber: table.tableNumber,
  };

  if (!isPayOsConfigured()) {
    const qrCode = buildVietQrPayload(env.PAYOS_BANK_BIN, env.PAYOS_ACCOUNT_NUMBER, finalAmount, description);
    bill = await prisma.bill.update({ where: { id: bill.id }, data: { payosQrCode: qrCode, payosPaymentLinkId: null } });
    return {
      ...base,
      qrCode,
      checkoutUrl: null,
      paymentLinkId: null,
      accountNumber: env.PAYOS_ACCOUNT_NUMBER,
      accountName: env.PAYOS_ACCOUNT_NAME,
      bankBin: env.PAYOS_BANK_BIN,
      demoMode: true,
    };
  }

  const returnUrl = `${env.APP_FRONTEND_URL}/pos`;
  const cancelUrl = returnUrl;
  const signData = `amount=${finalAmount}&cancelUrl=${cancelUrl}&description=${description}&orderCode=${orderCode}&returnUrl=${returnUrl}`;
  const payload = { orderCode, amount: finalAmount, description, cancelUrl, returnUrl, signature: hmacSha256(env.PAYOS_CHECKSUM_KEY!, signData) };
  let root: { code?: string; desc?: string; data?: Record<string, string> };
  try {
    const res = await fetch(env.PAYOS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-client-id': env.PAYOS_CLIENT_ID!, 'x-api-key': env.PAYOS_API_KEY! },
      body: JSON.stringify(payload),
    });
    root = (await res.json()) as typeof root;
  } catch (err) {
    throw new AppError(`Không thể kết nối tới cổng thanh toán VietQR payOS: ${(err as Error).message}`, 500);
  }
  if (!root || root.code !== '00' || !root.data) {
    throw new AppError(`Lỗi khởi tạo VietQR payOS: ${root?.desc ?? 'Không nhận được phản hồi từ payOS'}`, 502);
  }
  const d = root.data;
  await prisma.bill.update({ where: { id: bill.id }, data: { payosPaymentLinkId: d.paymentLinkId, payosQrCode: d.qrCode } });
  return {
    ...base,
    qrCode: d.qrCode,
    checkoutUrl: d.checkoutUrl,
    paymentLinkId: d.paymentLinkId,
    accountNumber: d.accountNumber || env.PAYOS_ACCOUNT_NUMBER,
    accountName: d.accountName || env.PAYOS_ACCOUNT_NAME,
    bankBin: d.bin || env.PAYOS_BANK_BIN,
  };
}

export function verifyWebhookSignature(data: Record<string, unknown>, signature: unknown): boolean {
  if (!env.PAYOS_CHECKSUM_KEY || typeof signature !== 'string' || !signature.trim()) return false;
  const signed = Object.keys(data)
    .sort()
    .map((k) => {
      const v = data[k];
      return `${k}=${v == null || v === 'null' ? '' : String(v)}`;
    })
    .join('&');
  return hmacSha256(env.PAYOS_CHECKSUM_KEY, signed).toLowerCase() === signature.trim().toLowerCase();
}

/** Mark the bill PAID, close the session, set the table DIRTY, resolve requests and broadcast (idempotent). */
export async function finalizePaidBill(billId: number, source: string) {
  const result = await prisma.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId } });
    if (!bill || bill.status === 'PAID') return null;
    const paid = await tx.bill.update({ where: { id: billId }, data: { status: 'PAID', paymentMethod: 'BANK_TRANSFER', paymentTime: new Date() } });
    const session = await tx.diningSession.update({ where: { id: bill.sessionId }, data: { status: 'COMPLETED', endTime: new Date() }, include: { table: true } });
    await tx.restaurantTable.update({ where: { id: session.tableId }, data: { status: 'DIRTY' } });
    await tx.serviceRequest.updateMany({ where: { tableId: session.tableId, status: 'PENDING' }, data: { status: 'RESOLVED' } });
    return { bill: paid, table: session.table };
  });
  if (!result) return;
  const { bill, table } = result;
  realtime.notifyPaymentUpdate(bill.id, table.id, table.tableNumber, 'BILL_PAID', {
    billId: bill.id,
    billCode: bill.billCode,
    finalAmount: bill.finalAmount,
    paymentMethod: 'BANK_TRANSFER',
    payosOrderCode: bill.payosOrderCode != null ? Number(bill.payosOrderCode) : 0,
  });
  realtime.notifyTableUpdate(table.id, table.tableNumber, 'DIRTY', 'Thanh toán chuyển khoản VietQR thành công. Bàn cần dọn');
  console.info(`[PayOS] Hóa đơn ${bill.billCode} (${bill.finalAmount}đ) đã thanh toán qua ${source}`);
}

export async function handleWebhook(payload: unknown) {
  if (payload == null || typeof payload !== 'object') return { code: '01', desc: 'Payload is null' };
  const body = payload as Record<string, unknown>;
  const data = body.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { code: '01', desc: 'Missing data object' };
  const dataMap = data as Record<string, unknown>;
  if (!verifyWebhookSignature(dataMap, body.signature)) throw new AppError('Chữ ký Webhook không hợp lệ!', 400);
  const raw = dataMap.orderCode;
  const orderCode = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : null;
  if (orderCode != null && String(dataMap.code) === '00') {
    const bill = await prisma.bill.findUnique({ where: { payosOrderCode: BigInt(orderCode) } });
    if (bill) await finalizePaidBill(bill.id, 'PAYOS_WEBHOOK');
    else console.warn(`[PayOS Webhook] Không tìm thấy hóa đơn tương ứng với payosOrderCode: ${orderCode}`);
  }
  return { code: '00', desc: 'success' };
}

async function findBillByOrderCode(orderCode: number) {
  const bill = await prisma.bill.findUnique({ where: { payosOrderCode: BigInt(orderCode) }, include: { session: { include: { table: true } } } });
  if (!bill) throw new NotFoundError(`Không tìm thấy hóa đơn với mã giao dịch payOS: ${orderCode}`);
  return bill;
}

const statusResponse = (orderCode: number, bill: Awaited<ReturnType<typeof findBillByOrderCode>>, status: string) => ({
  orderCode,
  amount: bill.finalAmount,
  status,
  billCode: bill.billCode,
  tableId: bill.session?.table.id ?? null,
  tableNumber: bill.session?.table.tableNumber ?? '',
});

export async function checkPaymentStatus(orderCode: number) {
  const bill = await findBillByOrderCode(orderCode);
  if (bill.status === 'PAID') return statusResponse(orderCode, bill, 'PAID');
  if (isPayOsConfigured()) {
    try {
      const base = env.PAYOS_API_URL.replace(/\/+$/, '');
      const res = await fetch(`${base}/${orderCode}`, { headers: { 'x-client-id': env.PAYOS_CLIENT_ID!, 'x-api-key': env.PAYOS_API_KEY! } });
      const root = (await res.json()) as { code?: string; data?: { status?: string } };
      if (root.code === '00' && (root.data?.status ?? '').toUpperCase() === 'PAID') {
        await finalizePaidBill(bill.id, 'PAYOS_STATUS_POLLING');
        return statusResponse(orderCode, bill, 'PAID');
      }
    } catch (err) {
      console.warn(`[PayOS] Tra cứu trạng thái đơn hàng ${orderCode} từ payOS API thất bại: ${(err as Error).message}`);
    }
  }
  return statusResponse(orderCode, bill, 'PENDING');
}

/** Demo mode only: the cashier confirms by hand that the VietQR transfer arrived. */
export async function confirmDemoPayment(orderCode: number) {
  if (isPayOsConfigured()) throw new AppError('Chỉ dùng được khi chạy chế độ demo (chưa cấu hình khóa PayOS).', 400);
  const bill = await findBillByOrderCode(orderCode);
  await finalizePaidBill(bill.id, 'DEMO_MANUAL_CONFIRM');
  return statusResponse(orderCode, bill, 'PAID');
}
