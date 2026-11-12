import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The admin app is served on its own host (e.g. admin.findwiseo.com). That host must forward /api to the same Express
// backend, so the admin cookie, CSRF cookie and API stay same-origin. In development, Vite forwards /api to port 4000.
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, proxy: { '/api': process.env.ADMIN_API_PROXY || 'http://localhost:4000' } },
  build: { sourcemap: false },
});
