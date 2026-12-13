import { createServer } from 'node:http';
import { createApp } from './app';
import { env } from './lib/env';
import { prisma } from './lib/prisma';
import { attachStompBroker, STOMP_PATH } from './realtime/stomp-broker';
import { startShiftMonitor } from './services/auth-service';

const app = createApp();
const server = createServer(app);
const wss = attachStompBroker(server);
startShiftMonitor();

server.listen(env.PORT, () => {
  console.log(`[ROMS] API  http://localhost:${env.PORT}/api`);
  console.log(`[ROMS] STOMP ws://localhost:${env.PORT}${STOMP_PATH}`);
});

const shutdown = () => {
  wss.close();
  server.close(() => {
    prisma.$disconnect().finally(() => process.exit(0));
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
