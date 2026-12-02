import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { HttpError } from '../lib/http-error';
import { placeOrderSchema, tableNumberParamSchema } from '../schemas/order';
import * as orderService from '../services/order-service';
import * as tableService from '../services/table-service';

const asyncHandler =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

function parseTableNumber(raw: string): number {
  const parsed = tableNumberParamSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
  return parsed.data;
}

export const tablesRouter = Router();

tablesRouter.get(
  '/:number',
  asyncHandler(async (req, res) => {
    res.json(await tableService.getTableByNumber(parseTableNumber(req.params.number)));
  }),
);

tablesRouter.get(
  '/:number/orders',
  asyncHandler(async (req, res) => {
    res.json(await orderService.listOpenOrders(parseTableNumber(req.params.number)));
  }),
);

tablesRouter.post(
  '/:number/orders',
  asyncHandler(async (req, res) => {
    const tableNumber = parseTableNumber(req.params.number);
    const parsed = placeOrderSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
    res.status(201).json(await orderService.placeOrder(tableNumber, parsed.data));
  }),
);
