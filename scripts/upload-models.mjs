// Uploads models/glb/*.glb and models/lib/*.webp into the D1 "assets" table,
// skipping files that are already there unchanged.
// Needs CLOUDFLARE_API_TOKEN (D1 edit) and the database id from wrangler.jsonc.
// Run it from a machine where Node can reach api.cloudflare.com directly.
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const cfg = readFileSync('wrangler.jsonc', 'utf8');
const db = cfg.match(/"database_id":\s*"([^"]+)"/)[1];
const headers = { authorization: 'Bearer ' + (process.env.CLOUDFLARE_API_TOKEN ?? ''), 'content-type': 'application/json' };
const api = 'https://api.cloudflare.com/client/v4';
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? (await (await fetch(api + '/accounts', { headers })).json()).result[0].id;
const query = async (sql, params = []) => {
  const r = await (await fetch(`${api}/accounts/${account}/d1/database/${db}/query`, { method: 'POST', headers, body: JSON.stringify({ sql, params }) })).json();
  if (!r.success) throw new Error(JSON.stringify(r.errors));
  return r.result[0].results;
};

const have = new Map((await query('SELECT path, etag FROM assets')).map((r) => [r.path, r.etag]));
const files = [
  ...readdirSync('models/glb').filter((n) => n.endsWith('.glb')).map((n) => ['models/glb/' + n, n, 'model/gltf-binary']),
  ...readdirSync('models/lib').filter((n) => /\.(webp|mp4)$/.test(n)).map((n) => ['models/lib/' + n, 'lib/' + n, n.endsWith('.mp4') ? 'video/mp4' : 'image/webp']),
];
// Several rows per request, kept under D1's limits (100 bound values, about 1 MB of hex).
let batch = [], size = 0, sent = 0;
const flush = async () => {
  if (!batch.length) return;
  await query('INSERT OR REPLACE INTO assets (path, type, etag, body) VALUES ' + batch.map(() => '(?, ?, ?, unhex(?))').join(', '), batch.flat());
  sent += batch.length; batch = []; size = 0;
};
for (const [file, path, type] of files) {
  const buf = readFileSync(file);
  const etag = createHash('sha256').update(buf).digest('hex').slice(0, 20);
  if (have.get(path) === etag) continue;
  if (batch.length >= 24 || size + buf.length > 450000) await flush();
  batch.push([path, type, etag, buf.toString('hex')]); size += buf.length;
}
await flush();
console.log(`${sent} uploaded, ${files.length - sent} already up to date`);
