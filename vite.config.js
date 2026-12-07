import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// /furnish and /dog-cycle are extra HTML entries. Dev rewrites the clean
// path onto the file. Cloudflare Pages already serves the html file at the
// extensionless path, so a _redirects rewrite back to the file would loop.
function htmlRoute(cleanPath, file) {
  return {
    name: `${cleanPath.slice(1)}-route`,
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url?.split('?')[0];
        if (url === cleanPath || url === `${cleanPath}/`) req.url = file;
        next();
      });
    },
  };
}

// Lists public/assets/furniture/*.glb so a dropped model joins the palette
// on refresh. The manifest is not hand-edited.
function furnitureManifest() {
  const dir = path.resolve('public/assets/furniture');
  const list = () => {
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith('.glb'))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({
        file: name,
        name: name.replace(/\.glb$/i, '').replace(/[-_]+/g, ' '),
        asset: `assets/furniture/${name}`,
      }));
  };
  return {
    name: 'furniture-manifest',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0];
        if (url !== '/assets/furniture/manifest.json') return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(list()));
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'assets/furniture/manifest.json',
        source: `${JSON.stringify(list(), null, 2)}\n`,
      });
    },
  };
}

// Static build output lands in dist/, which is suitable for a later
// Cloudflare Pages deploy. This config does not deploy anything.
export default defineConfig({
  plugins: [htmlRoute('/furnish', '/furnish.html'), htmlRoute('/dog-cycle', '/dog-cycle.html'), furnitureManifest()],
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
    rollupOptions: {
      input: {
        main: path.resolve(rootDir, 'index.html'),
        furnish: path.resolve(rootDir, 'furnish.html'),
        dogCycle: path.resolve(rootDir, 'dog-cycle.html'),
      },
    },
  },
});
