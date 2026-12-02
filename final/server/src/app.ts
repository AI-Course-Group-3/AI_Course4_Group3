import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import { AppError } from './lib/errors';
import { jsonReplacer } from './lib/json';
import { authenticate } from './middleware/auth';
import { errorHandler } from './middleware/error-handler';
import { traceId } from './middleware/trace-id';
import { adminMenuRouter } from './routes/admin-menu';
import { adminNotificationsRouter } from './routes/admin-notifications';
import { adminReservationsRouter } from './routes/admin-reservations';
import { adminStaffRouter } from './routes/admin-staff';
import { adminTablesRouter } from './routes/admin-tables';
import { adminZonesRouter } from './routes/admin-zones';
import { authRouter } from './routes/auth';
import { cashierRouter } from './routes/cashier';
import { customerRouter } from './routes/customer';
import { kitchenRouter } from './routes/kitchen';
import { paymentRouter } from './routes/payment';
import { reportsRouter } from './routes/reports';
import { restaurantProfileRouter } from './routes/restaurant-profile';
import { waiterRouter } from './routes/waiter';
import { uploadRoot } from './services/menu-service';

/** Build the Express app (no listen), so tests can drive it with supertest. */
export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('json replacer', jsonReplacer);
  app.set('trust proxy', true);

  app.use(traceId);
  app.use(express.json({ limit: '2mb' }));
  app.use(authenticate);

  // Uploaded dish images and logos (the old app served them from /uploads/menu/**).
  const uploads = express.static(uploadRoot(), { maxAge: '7d', fallthrough: true });
  app.use('/api/uploads/menu', uploads);
  app.use('/uploads/menu', uploads);

  app.get('/api/health', (_req, res) => {
    res.json({ success: true, message: 'OK', data: { status: 'UP' }, timestamp: new Date() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/admin/menu', adminMenuRouter);
  app.use('/api/admin/zones', adminZonesRouter);
  app.use('/api/admin/tables', adminTablesRouter);
  app.use('/api/admin/staff', adminStaffRouter);
  app.use('/api/admin/reservations', adminReservationsRouter);
  app.use('/api/admin/notifications', adminNotificationsRouter);
  app.use('/api/admin/reports', reportsRouter);
  app.use('/api/kitchen', kitchenRouter);
  app.use('/api/waiter', waiterRouter);
  app.use('/api/cashier', cashierRouter);
  app.use('/api/payment/payos', paymentRouter);
  app.use('/api/customer', customerRouter);
  app.use('/api', restaurantProfileRouter); // /api/public/restaurant/profile, /api/admin/restaurant/profile

  app.use('/api', (req, _res, next) => next(new AppError(`Không tìm thấy API: ${req.method} ${req.originalUrl}`, 404)));

  // After `npm run build`, also serve the built client (with index.html fallback for client-side paths),
  // so `npm start` runs the whole app on one port. In dev the Vite server on :5173 is used instead.
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (process.env.NODE_ENV !== 'test' && existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
