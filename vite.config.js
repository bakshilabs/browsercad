import { defineConfig } from 'vite';
import { createReadStream, existsSync } from 'node:fs';

// In development and preview, library models and their pictures come straight from
// models/ (when deployed, the Worker serves them from the database).
const serve = (dir, type) => (req, res, next) => {
  const file = dir + (req.url ?? '').split('?')[0].replace(/[^\w.-]/g, '');
  if (!existsSync(file) || file === dir) return next();
  res.setHeader('content-type', file.endsWith('.mp4') ? 'video/mp4' : type);
  createReadStream(file).pipe(res);
};
const library = (server) => {
  server.middlewares.use('/models', serve('models/glb/', 'model/gltf-binary'));
  server.middlewares.use('/lib', serve('models/lib/', 'image/webp'));
};

// Relative base so the built app can be served from any sub-path or static host.
export default defineConfig({
  base: './',
  plugins: [{ name: 'library-files', configureServer: library, configurePreviewServer: library }],
});
