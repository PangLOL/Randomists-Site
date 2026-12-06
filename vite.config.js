import { defineConfig } from 'vite';

// Static build output lands in dist/, which is suitable for a later
// Cloudflare Pages deploy. This config does not deploy anything.
export default defineConfig({
  server: {
    host: true,
    // Local room server: npm run room (wrangler on 8787). Production Pages
    // talks to the preview worker instead of this proxy.
    proxy: {
      '/rooms': {
        target: 'http://127.0.0.1:8787',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
