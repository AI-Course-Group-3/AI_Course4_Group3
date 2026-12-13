import { Router } from 'express';
import { handler } from '../lib/http';
import { requireRoles } from '../middleware/auth';
import { getOperationalHealth } from '../services/health-service';

// /actuator (Spring Boot Actuator + RestaurantOperationalHealthIndicator in the old app).
// health and info stay public like before; metrics show process details, so only a manager may read them.
export const actuatorRouter = Router();

actuatorRouter.get(
  '/health',
  handler(async (_req, res) => {
    const health = await getOperationalHealth();
    res.status(health.status === 'UP' ? 200 : 503).json(health);
  }),
);

actuatorRouter.get('/info', (_req, res) => {
  res.json({ app: { name: 'ROMS', description: 'Restaurant Ordering Management System', version: '1.0.0', stack: 'Node.js + Express + Prisma' } });
});

actuatorRouter.get('/metrics', requireRoles('MANAGER'), (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    uptimeSeconds: Math.round(process.uptime()),
    memory: { rssBytes: mem.rss, heapUsedBytes: mem.heapUsed, heapTotalBytes: mem.heapTotal },
    nodeVersion: process.version,
  });
});
