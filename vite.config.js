import { defineConfig } from 'vite';

// Static build output lands in dist/, which is suitable for a later
// Cloudflare Pages deploy. This config does not deploy anything.
export default defineConfig({
  server: {
    host: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
