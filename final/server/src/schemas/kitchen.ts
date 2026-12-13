import { z } from 'zod';
import { reqStr } from './common';

// UpdateKitchenStatusRequest / BatchKitchenItemStatusRequest / BatchKitchenItemRushRequest.
const idList = z
  .array(z.coerce.number().int().positive(), { required_error: 'Danh sách ID món không được để trống' })
  .min(1, 'Danh sách ID món không được để trống');

export const kitchenStatusSchema = z.object({ status: reqStr('Trạng thái mới không được để trống') });
export const batchKitchenStatusSchema = z.object({ itemIds: idList, status: reqStr('Trạng thái không được để trống') });
export const batchKitchenRushSchema = z.object({ itemIds: idList });
