import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import { API_DOCS_HTML, buildOpenApi, type Mount } from './lib/api-docs';
import { AppError } from './lib/errors';
import { jsonReplacer } from './lib/json';
import { authenticate } from './middleware/auth';
import { errorHandler } from './middleware/error-handler';
import { traceId } from './middleware/trace-id';
import { actuatorRouter } from './routes/actuator';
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

/** Every /api router with its base path (same paths as the old Spring controllers). */
export const API_MOUNTS: Mount[] = [
  { base: '/api/auth', router: authRouter, tag: 'Auth' },
  { base: '/api/admin/menu', router: adminMenuRouter, tag: 'Admin Menu' },
  { base: '/api/admin/zones', router: adminZonesRouter, tag: 'Admin Zones' },
  { base: '/api/admin/tables', router: adminTablesRouter, tag: 'Admin Tables' },
  { base: '/api/admin/staff', router: adminStaffRouter, tag: 'Admin Staff' },
  { base: '/api/admin/reservations', router: adminReservationsRouter, tag: 'Admin Reservations' },
  { base: '/api/admin/notifications', router: adminNotificationsRouter, tag: 'Admin Notifications' },
  { base: '/api/admin/reports', router: reportsRouter, tag: 'Reports' },
  { base: '/api/kitchen', router: kitchenRouter, tag: 'Kitchen' },
  { base: '/api/waiter', router: waiterRouter, tag: 'Waiter' },
  { base: '/api/cashier', router: cashierRouter, tag: 'Cashier' },
  { base: '/api/payment/payos', router: paymentRouter, tag: 'Payment' },
  { base: '/api/customer', router: customerRouter, tag: 'Customer' },
  { base: '/api', router: restaurantProfileRouter, tag: 'Restaurant Profile' }, // /api/public/restaurant/profile, /api/admin/restaurant/profile
];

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

  for (const m of API_MOUNTS) app.use(m.base, m.router);

  // Old Spring Boot Actuator + springdoc endpoints.
  app.use('/actuator', actuatorRouter);
  const openApi = buildOpenApi([...API_MOUNTS, { base: '/actuator', router: actuatorRouter, tag: 'Actuator' }], { '/api/health': ['get'] });
  app.get('/v3/api-docs', (_req, res) => res.json(openApi));
  app.get(['/swagger-ui.html', '/swagger-ui', '/api-docs'], (_req, res) => res.type('html').send(API_DOCS_HTML));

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
