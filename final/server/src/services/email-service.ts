import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../lib/env';
import { AppError } from '../lib/errors';
import { fmtDDMMYYYY, fmtHHmm } from '../lib/time';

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

const from = () => `"ROMS Restaurant" <${env.MAIL_FROM ?? env.MAIL_USERNAME}>`;

const wrap = (title: string, body: string) => `<!doctype html><html><body style="font-family:Inter,Arial,sans-serif;background:#FFF8F6;padding:24px">
<div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #F1DFDA">
<h2 style="color:#9D4124;margin-top:0">${title}</h2>${body}
<p style="color:#89726B;font-size:12px;margin-top:28px">ROMS - Restaurant Ordering Management System</p></div></body></html>`;

export async function sendOtpEmail(toEmail: string, recipientName: string | null, otp: string): Promise<boolean> {
  if (!toEmail.trim()) return false;
  const name = recipientName?.trim() || 'Quản lý';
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

type ReservationMail = { customerEmail: string | null; customerName: string; bookingCode: string | null; reservationTime: Date; guestCount: number };

/** Fire-and-forget reservation emails (skipped silently when SMTP or the guest email is missing). */
function sendAsync(to: string | null, subject: string, html: string) {
  if (!to || !to.trim() || !isMailConfigured()) return;
  getTransporter()
    .sendMail({ from: from(), to: to.trim(), subject, html })
    .catch((err: unknown) => console.warn('[EMAIL SERVICE] Gửi email thất bại:', err instanceof Error ? err.message : err));
}

const reservationLines = (r: ReservationMail) =>
  `<p>Mã đặt bàn: <b>#${r.bookingCode}</b><br/>Thời gian: <b>${fmtHHmm(r.reservationTime)} ngày ${fmtDDMMYYYY(r.reservationTime)}</b><br/>Số khách: <b>${r.guestCount}</b></p>`;

export function sendReservationCreatedEmail(r: ReservationMail) {
  sendAsync(
    r.customerEmail,
    `[ROMS Restaurant] Tiếp nhận yêu cầu đặt bàn thành công - Mã #${r.bookingCode}`,
    wrap('Đã tiếp nhận yêu cầu đặt bàn', `<p>Xin chào <b>${r.customerName}</b>,</p>${reservationLines(r)}<p>Quản lý sẽ gọi điện xác nhận trong ít phút.</p>`),
  );
}

export function sendReservationConfirmedEmail(r: ReservationMail, tableNumber: string, zoneName: string) {
  sendAsync(
    r.customerEmail,
    `[ROMS Restaurant] Yêu cầu đặt bàn của bạn đã được xác nhận - Bàn ${tableNumber} (Mã #${r.bookingCode})`,
    wrap('Đặt bàn đã được xác nhận', `<p>Xin chào <b>${r.customerName}</b>,</p>${reservationLines(r)}<p>Bàn của bạn: <b>${tableNumber}</b> – ${zoneName}.</p>`),
  );
}

export function sendReservationCancelledEmail(r: ReservationMail, cancelReason: string) {
  sendAsync(
    r.customerEmail,
    `[ROMS Restaurant] Thông báo hủy yêu cầu đặt bàn #${r.bookingCode}`,
    wrap('Yêu cầu đặt bàn đã bị hủy', `<p>Xin chào <b>${r.customerName}</b>,</p>${reservationLines(r)}<p>Lý do: ${cancelReason}</p>`),
  );
}
