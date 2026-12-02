import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { HttpError } from '../lib/http-error';
import { orderItemStatusFilterSchema } from '../schemas/order';
import * as service from '../services/order-item-service';

const asyncHandler =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

export const orderItemsRouter = Router();

orderItemsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = orderItemStatusFilterSchema.safeParse(
      typeof req.query.status === 'string' ? req.query.status : undefined,
    );
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
    res.json(await service.listOrderItems(parsed.data));
  }),
);
