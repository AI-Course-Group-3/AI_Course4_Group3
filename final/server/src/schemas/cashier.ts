import { z } from 'zod';
import { optBool, optIsoDate, optMoney, optStr, reqStr } from './common';

// CashierCheckoutRequest / ManagerApprovalRequest / CloseShiftRequest.
const managerPin = reqStr('Mã PIN Quản lý là bắt buộc!').pipe(z.string().regex(/^\d{6}$/, 'Mã PIN Quản lý phải gồm đúng 6 chữ số!'));

export const checkoutSchema = z.object({
  paymentMethod: reqStr('Phương thức thanh toán là bắt buộc!'),
  // discountType / discountValue / taxRate were accepted but not applied by the old service; kept for API compatibility.
  discountType: optStr,
  discountValue: optMoney,
  taxRate: optMoney,
  cashGiven: optMoney,
  forceCheckout: optBool,
  managerPin: optStr,
  note: optStr,
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const managerApprovalSchema = z.object({ managerPin, reason: optStr });
export type ManagerApprovalInput = z.infer<typeof managerApprovalSchema>;

export const closeShiftSchema = z.object({
  managerPin,
  shiftType: optStr,
  countedCash: optMoney,
  theoreticalCash: optMoney,
  cashDifference: optMoney,
  reason: optStr,
  handoverNote: optStr,
});
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;

export const invoiceQuerySchema = z.object({ date: optIsoDate, paymentMethod: optStr, search: optStr });
export const shiftSummaryQuerySchema = z.object({ shiftType: optStr, date: optIsoDate, openingCash: optMoney });
