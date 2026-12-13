import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev server: the client calls /api/* and the STOMP WebSocket /ws-roms-native only;
// Vite proxies both to the Express server (PORT, default 3000).
const apiTarget = `http://localhost:${process.env.SERVER_PORT ?? 3000}`;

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
