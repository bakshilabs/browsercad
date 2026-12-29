import { defineConfig } from 'vite';
import { createReadStream, existsSync } from 'node:fs';

// In development and preview, library models come straight from models/glb
// (when deployed, the Worker serves them from the database).
const models = (server) => void server.middlewares.use('/models', (req, res, next) => {
  const file = 'models/glb/' + (req.url ?? '').split('?')[0].replace(/[^\w.-]/g, '');
  if (!file.endsWith('.glb') || !existsSync(file)) return next();
  res.setHeader('content-type', 'model/gltf-binary');
  createReadStream(file).pipe(res);
});

// Relative base so the built app can be served from any sub-path or static host.
export default defineConfig({
  base: './',
  plugins: [{ name: 'library-models', configureServer: models, configurePreviewServer: models }],
});
