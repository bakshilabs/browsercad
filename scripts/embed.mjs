// Packs the built app into the Worker itself, for deploying from places where
// Wrangler's separate static-asset upload is not available. Output: .embed/
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.json': 'application/json' };
const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

rmSync('.embed', { recursive: true, force: true });
mkdirSync('.embed');
const files = walk('dist');
let out = "import app from '../worker/index.js';\n";
files.forEach((f, i) => { writeFileSync(`.embed/${i}.bin`, readFileSync(f)); out += `import f${i} from './${i}.bin';\n`; });
out += 'const FILES = {\n' + files.map((f, i) => `  ${JSON.stringify('/' + relative('dist', f).replaceAll('\\', '/'))}: [f${i}, ${JSON.stringify(TYPES[extname(f)] ?? 'application/octet-stream')}],`).join('\n') + '\n};\n';
out += `const ASSETS = { fetch(request) {
  const path = new URL(request.url).pathname;
  const hit = FILES[path] ?? FILES['/index.html'];
  const hashed = path.startsWith('/assets/');
  return new Response(hit[0], { headers: { 'content-type': hit[1], 'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache' } });
} };
export default { fetch: (request, env, ctx) => app.fetch(request, { ...env, ASSETS }, ctx) };
`;
writeFileSync('.embed/worker.js', out);
console.log(`Embedded ${files.length} files`);
