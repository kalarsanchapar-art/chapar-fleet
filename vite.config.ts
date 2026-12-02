import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // نسبی بودن مسیرها باعث می‌شود خروجی build هم روی سرور و هم به‌صورت فایل محلی باز شود.
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
