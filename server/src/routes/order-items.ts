import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { HttpError } from '../lib/http-error';
import { idParamSchema } from '../schemas/menu-item';
import { changeOrderItemStatusSchema, orderItemStatusFilterSchema } from '../schemas/order';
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

orderItemsRouter.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.safeParse(req.params.id);
    if (!id.success) throw new HttpError(400, id.error.issues[0].message);
    const body = changeOrderItemStatusSchema.safeParse(req.body ?? {});
    if (!body.success) throw new HttpError(400, body.error.issues[0].message);
    res.json(await service.changeOrderItemStatus(id.data, body.data.status));
  }),
);
