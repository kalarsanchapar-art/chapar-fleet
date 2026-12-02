import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // نسبی بودن مسیرها باعث می‌شود خروجی build هم روی سرور و هم به‌صورت فایل محلی باز شود.
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      // در اجرای محلی، درخواست‌های /api به سرور Node هدایت می‌شوند.
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
