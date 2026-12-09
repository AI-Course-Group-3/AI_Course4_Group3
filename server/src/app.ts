import express from 'express';
import { billsRouter } from './routes/bills';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { menuItemsRouter } from './routes/menu-items';
import { orderItemsRouter } from './routes/order-items';
import { tablesRouter } from './routes/tables';

export const app = express();

// Lab 07 F5: do not tell attackers which framework runs here, and stop MIME sniffing of API responses.
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});
app.use(express.json());
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});
app.use('/api/menu-items', menuItemsRouter);
app.use('/api/tables', tablesRouter);
app.use('/api/order-items', orderItemsRouter);
app.use('/api/bills', billsRouter);
app.use(notFoundHandler);
app.use(errorHandler);
