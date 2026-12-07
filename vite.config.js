import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// /furnish is a second HTML entry. Dev rewrites the clean path onto
// furnish.html. Cloudflare Pages serves that file at /furnish as well;
// public/_redirects repeats the rewrite so the preview does not depend on
// clean-URL guessing.
function furnishRoute() {
  return {
    name: 'furnish-route',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url?.split('?')[0];
        if (url === '/furnish' || url === '/furnish/') req.url = '/furnish.html';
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
  plugins: [furnishRoute(), furnitureManifest()],
  server: {
    host: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(rootDir, 'index.html'),
        furnish: path.resolve(rootDir, 'furnish.html'),
      },
    },
  },
});
