import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../lib/env';
import { AppError } from '../lib/errors';
import { fmtDDMMYYYY, fmtHHmm } from '../lib/time';
import { prisma } from '../lib/prisma';

// Port of EmailServiceImpl (Gmail SMTP in the old app). SMTP settings come from .env (MAIL_*).
// Without SMTP the OTP is printed to the server log in development so the PIN-reset flow can be demoed.
let transporter: Transporter | null = null;

const isMailConfigured = () => Boolean(env.MAIL_HOST && env.MAIL_USERNAME && env.MAIL_PASSWORD);

function getTransporter(): Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.MAIL_HOST,
      port: env.MAIL_PORT,
      secure: env.MAIL_PORT === 465,
      auth: { user: env.MAIL_USERNAME, pass: env.MAIL_PASSWORD },
      connectionTimeout: 5000,
      socketTimeout: 5000,
    });
  }
  return transporter;
}

/** Guest-typed text (name, note, reason) goes into HTML mail, so escape it. */
export const escapeHtml = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const from = () => `"ROMS Restaurant" <${env.MAIL_FROM ?? env.MAIL_USERNAME}>`;

const wrap = (title: string, body: string) => `<!doctype html><html><body style="font-family:Inter,Arial,sans-serif;background:#FFF8F6;padding:24px">
<div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #F1DFDA">
<h2 style="color:#9D4124;margin-top:0">${title}</h2>${body}
<p style="color:#89726B;font-size:12px;margin-top:28px">ROMS - Restaurant Ordering Management System</p></div></body></html>`;

export async function sendOtpEmail(toEmail: string, recipientName: string | null, otp: string): Promise<boolean> {
  if (!toEmail.trim()) return false;
  const name = escapeHtml(recipientName?.trim() || 'Quản lý');
  if (!isMailConfigured()) {
    if (env.NODE_ENV === 'production') {
      throw new AppError('Hệ thống chưa thiết lập cấu hình gửi email thật (Gmail SMTP). Vui lòng cấu hình tài khoản gửi thư!', 500);
    }
    console.warn(`[EMAIL SERVICE] SMTP chưa cấu hình – OTP đặt lại PIN cho ${name} <${toEmail}>: ${otp} (chỉ hiển thị ở môi trường dev)`);
    return true;
  }
  try {
    await getTransporter().sendMail({
      from: from(),
      to: toEmail,
      subject: `[ROMS] Mã xác thực OTP đặt lại mã PIN Quản lý: ${otp}`,
      html: wrap(
        'Mã xác thực đặt lại mã PIN',
        `<p>Xin chào <b>${name}</b>,</p><p>Mã OTP để đặt lại mã PIN Quản lý của bạn là:</p>
<p style="font-size:32px;letter-spacing:8px;font-weight:800;color:#1F1B1A">${otp}</p>
<p>Mã có hiệu lực trong <b>5 phút</b>. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`,
      ),
    });
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new AppError(`Không thể gửi email OTP qua máy chủ Gmail: ${msg}. Vui lòng kiểm tra lại cấu hình hoặc thử lại sau!`, 500);
  }
}

export type ReservationMail = {
  customerEmail: string | null;
  customerName: string;
  customerPhone?: string | null;
  bookingCode: string | null;
  reservationTime: Date;
  guestCount: number;
  requestedZone?: string | null;
  note?: string | null;
  items?: { quantity: number; subtotal: number; menuItem?: { name: string } | null }[];
};

/** Fire-and-forget reservation emails (skipped silently when SMTP or the guest email is missing). */
function sendAsync(to: string | null, subject: string, buildHtml: (contact: string) => string) {
  if (!to || !to.trim() || !isMailConfigured()) return;
  restaurantContact()
    .then((contact) => getTransporter().sendMail({ from: from(), to: to.trim(), subject, html: buildHtml(contact) }))
    .catch((err: unknown) => console.warn('[EMAIL SERVICE] Gửi email thất bại:', err instanceof Error ? err.message : err));
}

/** Hotline line in the footer (the old template hard-coded it; here it comes from the restaurant profile). */
async function restaurantContact() {
  const p = await prisma.restaurantProfile.findFirst();
  return p ? `Hotline: ${escapeHtml(p.phone)} • ${escapeHtml(p.brandName || p.name)}` : '';
}

const vnd = (n: number) => `${n.toLocaleString('vi-VN')}₫`;

/** Old resolveZoneDisplayName(): requested zone code → friendly name. */
export function zoneDisplayName(zoneCode: string | null | undefined) {
  if (!zoneCode || !zoneCode.trim()) return 'Tùy chọn sắp xếp của nhà hàng';
  switch (zoneCode.trim().toUpperCase()) {
    case 'VIP':
      return 'Phòng VIP Riêng Tư';
    case 'ZONE_1':
      return 'Tầng 1 - Sảnh Chính';
    case 'ZONE_2':
      return 'Tầng 2 - Ban Công Thoáng Mát';
    default:
      return zoneCode;
  }
}

/** Old buildPreOrderItemsHtml(): table of pre-ordered dishes with the running total. */
export function preOrderItemsHtml(r: ReservationMail) {
  const rows = (r.items ?? []).filter((i) => i.quantity > 0);
  if (rows.length === 0) return '';
  const total = rows.reduce((sum, i) => sum + (i.subtotal ?? 0), 0);
  const td = 'padding:8px 12px;border-bottom:1px dashed #EAE0DE';
  return `<div style="margin:18px 0;border:1px solid #EAE0DE;border-radius:12px;overflow:hidden">
<div style="background:#FDF9F7;padding:10px 14px;font-weight:800;border-bottom:1px solid #EAE0DE">📋 Danh Sách Món Ăn Đặt Trước:</div>
<table style="width:100%;border-collapse:collapse;font-size:13px">
<tr style="background:#FAF7F5;text-align:left"><th style="padding:8px 12px">Món ăn</th><th style="padding:8px 12px;text-align:center">SL</th><th style="padding:8px 12px;text-align:right">Thành tiền</th></tr>
${rows
  .map(
    (i) =>
      `<tr><td style="${td};font-weight:600">${escapeHtml(i.menuItem?.name ?? 'Món ăn')}</td><td style="${td};text-align:center">x${i.quantity}</td><td style="${td};text-align:right;color:#9D4124;font-weight:700">${vnd(i.subtotal ?? 0)}</td></tr>`,
  )
  .join('')}
<tr style="background:#FFF8F6;font-weight:800"><td colspan="2" style="padding:12px">Tổng tiền tạm tính món đặt trước:</td><td style="padding:12px;text-align:right;color:#9D4124">${vnd(total)}</td></tr>
</table></div>`;
}

const row = (label: string, value: string) => `<tr><td style="padding:4px 0;color:#89726B;width:170px">${label}</td><td style="padding:4px 0;font-weight:600">${value}</td></tr>`;

function detailsTable(r: ReservationMail, extra: string[] = []) {
  const when = `${fmtHHmm(r.reservationTime)} ngày ${fmtDDMMYYYY(r.reservationTime)}`;
  return `<table style="width:100%;font-size:14px">${[
    row('🏷️ Mã đặt chỗ:', `#${escapeHtml(r.bookingCode ?? 'N/A')}`),
    row('👤 Khách hàng:', escapeHtml(r.customerName || 'Quý khách')),
    row('📞 Số điện thoại:', escapeHtml(r.customerPhone ?? '')),
    row('✉️ Email thông báo:', escapeHtml(r.customerEmail ?? '')),
    row('📅 Thời gian hẹn:', when),
    row('👥 Số lượng khách:', `${r.guestCount} người`),
    ...extra,
    row('📝 Ghi chú:', r.note && r.note.trim() ? escapeHtml(r.note.trim()) : 'Không có'),
  ].join('')}</table>`;
}

const footer = (contact: string) => (contact ? `<p style="color:#56423D;font-size:13px">${contact}</p>` : '');

export function buildReservationCreatedHtml(r: ReservationMail, contact = '') {
  return wrap(
    '⏳ Đã tiếp nhận yêu cầu đặt bàn',
    `<p>Xin chào <b>${escapeHtml(r.customerName || 'Quý khách')}</b>, ROMS Restaurant đã nhận yêu cầu đặt bàn của Quý khách.</p>
${detailsTable(r, [row('📍 Khu vực mong muốn:', escapeHtml(zoneDisplayName(r.requestedZone))), row('⚡ Trạng thái:', 'Chờ Quản lý xác nhận &amp; xếp bàn')])}
${preOrderItemsHtml(r)}
<p><b>Quy trình tiếp theo:</b> Quản lý sẽ bố trí vị trí bàn phù hợp nhất theo yêu cầu. Ngay sau khi xếp bàn xong, hệ thống sẽ tự động gửi email xác nhận kèm vị trí bàn cụ thể.</p>${footer(contact)}`,
  );
}

export function buildReservationConfirmedHtml(r: ReservationMail, tableNumber: string, zoneName: string, contact = '') {
  const table = escapeHtml(tableNumber);
  return wrap(
    '✅ Đã xác nhận &amp; đã xếp bàn',
    `<p>Xin chào <b>${escapeHtml(r.customerName || 'Quý khách')}</b>, yêu cầu đặt bàn đã được xếp vị trí bàn thành công.</p>
<p style="text-align:center;font-size:28px;font-weight:800;color:#9D4124;margin:16px 0">${table}<br/><span style="font-size:14px;color:#56423D">${escapeHtml(zoneName)}</span></p>
${detailsTable(r, [row('🪑 Vị trí đã bố trí:', `${table} – ${escapeHtml(zoneName)}`), row('⚡ Trạng thái:', 'Đã xác nhận &amp; Khóa giữ chỗ an toàn')])}
${preOrderItemsHtml(r)}
<p><b>Cam kết giữ chỗ an toàn:</b> Bàn ${table} được khóa độc quyền trước 60 phút và nhà hàng bảo lưu giữ chỗ tối đa 45 phút.</p>
<p><b>Hướng dẫn khi đến nhà hàng:</b> Quý khách chỉ cần đọc mã <b>#${escapeHtml(r.bookingCode ?? '')}</b> hoặc số điện thoại <b>${escapeHtml(r.customerPhone ?? '')}</b> cho nhân viên đón tiếp.</p>${footer(contact)}`,
  );
}

export function buildReservationCancelledHtml(r: ReservationMail, cancelReason: string, contact = '') {
  const reason = cancelReason && cancelReason.trim() ? cancelReason.trim() : 'Quản lý cập nhật theo yêu cầu khách hàng';
  return wrap(
    '❌ Yêu cầu đặt bàn đã bị hủy',
    `<p>Xin chào <b>${escapeHtml(r.customerName || 'Quý khách')}</b>, rất tiếc yêu cầu đặt bàn của Quý khách đã bị hủy.</p>
${detailsTable(r)}
<p><b>Lý do hủy:</b> ${escapeHtml(reason)}</p>
<p>Quý khách có thể đặt lại vào khung giờ khác trên website của nhà hàng.</p>${footer(contact)}`,
  );
}

export function sendReservationCreatedEmail(r: ReservationMail) {
  sendAsync(r.customerEmail, `[ROMS Restaurant] Tiếp nhận yêu cầu đặt bàn thành công - Mã #${r.bookingCode}`, (c) => buildReservationCreatedHtml(r, c));
}

export function sendReservationConfirmedEmail(r: ReservationMail, tableNumber: string, zoneName: string) {
  sendAsync(
    r.customerEmail,
    `[ROMS Restaurant] Yêu cầu đặt bàn của bạn đã được xác nhận - Bàn ${tableNumber} (Mã #${r.bookingCode})`,
    (c) => buildReservationConfirmedHtml(r, tableNumber, zoneName, c),
  );
}

export function sendReservationCancelledEmail(r: ReservationMail, cancelReason: string) {
  sendAsync(r.customerEmail, `[ROMS Restaurant] Thông báo hủy yêu cầu đặt bàn #${r.bookingCode}`, (c) => buildReservationCancelledHtml(r, cancelReason, c));
}
