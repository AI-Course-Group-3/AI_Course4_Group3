import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { HttpError } from '../lib/http-error';
import { idParamSchema, menuItemSchema } from '../schemas/menu-item';
import * as service from '../services/menu-item-service';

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

function parseBody(body: unknown) {
  const parsed = menuItemSchema.safeParse(body ?? {});
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
  return parsed.data;
}

export const menuItemsRouter = Router();

menuItemsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(await service.listMenuItems());
  }),
);

menuItemsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await service.getMenuItem(parseId(req.params.id)));
  }),
);

menuItemsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const created = await service.createMenuItem(parseBody(req.body));
    res.status(201).json(created);
  }),
);

menuItemsRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    res.json(await service.updateMenuItem(id, parseBody(req.body)));
  }),
);

menuItemsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await service.deleteMenuItem(parseId(req.params.id));
    res.status(204).end();
  }),
);
