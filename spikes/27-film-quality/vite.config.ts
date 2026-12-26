import { createReadStream, existsSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { defineConfig } from 'vite';

/** Where Backstage's models are on this PC, for a local run. A published page has them beside it. */
const MODELS = process.env['BACKSTAGE_MODELS'] ?? 'C:/dev/backstage-assets/models';

export default defineConfig({
  define: { PAGE_COMMIT: JSON.stringify(process.env['GITHUB_SHA']?.slice(0, 7) ?? 'local') },
  server: { port: 5190, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 9000 },
  plugins: [
    {
      name: 'local-models',
      configureServer(server) {
        server.middlewares.use('/backstage', (req, res, next) => {
          const path = normalize(decodeURIComponent((req.url ?? '').split('?')[0]!));
          const file = join(MODELS, path);
          if (path.includes('..') || !/\.(glb|vrm)$/.test(file) || !existsSync(file)) return next();
          res.setHeader('content-type', 'model/gltf-binary');
          createReadStream(file).pipe(res);
        });
      },
    },
  ],
});
