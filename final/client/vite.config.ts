import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev server: the client calls /api/* and the STOMP WebSocket /ws-roms-native only;
// Vite proxies both to the Express server. Use the same PORT as the server reads from final/.env
// (only that one line is read), so changing PORT there does not break the proxy.
function serverPort(): string {
  if (process.env.SERVER_PORT) return process.env.SERVER_PORT;
  const envFile = path.resolve(__dirname, '../.env');
  if (existsSync(envFile)) {
    const match = readFileSync(envFile, 'utf8').match(/^\s*PORT\s*=\s*"?(\d+)"?\s*$/m);
    if (match) return match[1];
  }
  return '3000';
}
const apiTarget = `http://localhost:${serverPort()}`;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/ws-roms-native': { target: apiTarget, ws: true, changeOrigin: true },
    },
  },
});
