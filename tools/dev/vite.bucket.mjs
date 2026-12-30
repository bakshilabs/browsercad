// Test server: the built app, with the IKEA catalogue's files read from the real bucket.
import { execFile } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
const ACC = process.env.CF_ACC, repo = '/home/user/browsercad/models/';
const local = (req, res, next) => {
  const u = (req.url ?? '').split('?')[0];
  const f = u.startsWith('/models/') ? repo + 'glb/' + u.slice(8).replace(/[^\w.-]/g, '') : u.startsWith('/lib/') ? repo + 'lib/' + u.slice(5).replace(/[^\w.-]/g, '') : null;
  if (f && existsSync(f) && !f.endsWith('/')) { res.setHeader('content-type', f.endsWith('.glb') ? 'model/gltf-binary' : f.endsWith('.mp4') ? 'video/mp4' : 'image/webp'); return createReadStream(f).pipe(res); }
  const m = /^\/models\/ikea_(\d+)\.glb$/.exec(u), p = /^\/lib\/ikea_(\d+)\.(plan|thumb)\.webp$/.exec(u);
  const key = m ? `glb/${m[1]}.glb` : p ? `lib/${p[1]}.${p[2]}.webp` : u === '/lib/ikea-index.json' ? 'index.json' : null;
  if (!key) return next();
  execFile('curl', ['-s', '--fail', '-H', 'Authorization: Bearer proxy-injected', `https://api.cloudflare.com/client/v4/accounts/${ACC}/r2/buckets/ikea-library/objects/${key}`], { encoding: 'buffer', maxBuffer: 1 << 26 }, (e, out) => {
    if (e) { res.statusCode = 404; return res.end('none'); }
    res.setHeader('content-type', m ? 'model/gltf-binary' : p ? 'image/webp' : 'application/json'); res.end(out);
  });
};
export default { base: './', plugins: [{ name: 'ikea-test', configurePreviewServer: (s) => { s.middlewares.use(local); } }] };
