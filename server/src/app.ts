import express from 'express';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { menuItemsRouter } from './routes/menu-items';

export const app = express();

app.use(express.json());
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});
app.use('/api/menu-items', menuItemsRouter);
app.use(notFoundHandler);
app.use(errorHandler);
