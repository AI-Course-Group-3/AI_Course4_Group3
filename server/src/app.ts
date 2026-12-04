import express from 'express';
import { billsRouter } from './routes/bills';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { menuItemsRouter } from './routes/menu-items';
import { orderItemsRouter } from './routes/order-items';
import { tablesRouter } from './routes/tables';

export const app = express();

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
