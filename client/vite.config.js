import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Static hosts such as Vercel serve 404.html, with a 404 status, for any path that is not a file and not one of the
// app routes rewritten in vercel.json. A copy of index.html there lets the app show its own "page not found" screen
// while search engines and monitors still receive a real 404.
function notFoundPage() {
  let outDir = 'dist';
  return {
    name: 'findwiseo-404-page',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir); },
    closeBundle() {
      fs.copyFileSync(path.join(outDir, 'index.html'), path.join(outDir, '404.html'));
    },
  };
}

export default defineConfig({
  plugins: [react(), notFoundPage()],
  server: {
    port: 5173,
    proxy: {
      // Forward API calls to the Express server during development.
      '/api': 'http://localhost:4000',
    },
  },
});
