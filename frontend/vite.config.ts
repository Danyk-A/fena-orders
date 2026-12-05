import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: true,
    // In dev the API runs separately; in Docker nginx does the same proxying.
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:3000' },
  },
});
