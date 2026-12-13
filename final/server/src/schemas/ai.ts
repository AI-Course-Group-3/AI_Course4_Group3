import { z } from 'zod';
import { optInt, optStr, reqStr } from './common';

// CustomerAiChatRequest.
export const aiChatSchema = z.object({
  message: reqStr('Nội dung câu hỏi không được để trống'),
  tableId: optInt,
  tableNumber: optStr,
  guestCount: optInt,
  cartItems: z.array(z.string()).nullish(),
  history: z.array(z.object({ role: optStr, text: optStr })).nullish(),
});
export type AiChatInput = z.infer<typeof aiChatSchema>;
