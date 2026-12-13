import { z } from 'zod';
import { optBool, optMoney, optStr, reqId } from './common';

// CreatePayOsPaymentRequest (discount / tax fields were accepted but not applied by the old service).
export const createPayOsSchema = z.object({
  tableId: reqId('tableId không được để trống'),
  discountType: optStr,
  discountValue: optMoney,
  taxRate: optMoney,
  note: optStr,
  forceCheckout: optBool,
  managerPin: optStr,
});
export type CreatePayOsInput = z.infer<typeof createPayOsSchema>;
