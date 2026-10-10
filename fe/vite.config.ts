import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/ws': {
        target: process.env.WS_BACKEND_URL ?? 'ws://127.0.0.1:4000',
        ws: true,
      },
    },
  },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
