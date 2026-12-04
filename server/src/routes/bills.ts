import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { HttpError } from '../lib/http-error';
import { openBillSchema, payBillSchema } from '../schemas/bill';
import { idParamSchema } from '../schemas/menu-item';
import * as billService from '../services/bill-service';

const asyncHandler =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

function parseId(raw: string): number {
  const parsed = idParamSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
  return parsed.data;
}

export const billsRouter = Router();

// Opens the table's bill (or returns the OPEN one with a fresh total).
billsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = openBillSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
    res.json(await billService.openBill(parsed.data.tableNumber));
  }),
);

billsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await billService.getBill(parseId(req.params.id)));
  }),
);

billsRouter.post(
  '/:id/payment',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const parsed = payBillSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
    res.json(await billService.payBill(id, parsed.data.paymentMethod));
  }),
);
