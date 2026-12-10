import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Em "npm run dev:full" as chamadas /api são enviadas ao Wrangler (porta 8788).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8788', changeOrigin: true } },
  },
  build: { outDir: 'dist', sourcemap: false },
});
