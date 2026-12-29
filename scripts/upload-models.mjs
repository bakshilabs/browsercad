// Uploads models/glb/*.glb into the D1 "assets" table (skipping unchanged files).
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
let sent = 0;
for (const f of readdirSync('models/glb').filter((n) => n.endsWith('.glb'))) {
  const buf = readFileSync('models/glb/' + f);
  const etag = createHash('sha256').update(buf).digest('hex').slice(0, 20);
  if (have.get(f) === etag) continue;
  await query('INSERT OR REPLACE INTO assets (path, type, etag, body) VALUES (?, ?, ?, unhex(?))', [f, 'model/gltf-binary', etag, buf.toString('hex')]);
  sent++;
  console.log('uploaded', f, (buf.length / 1024 | 0) + ' KB');
}
console.log(`${sent} uploaded, ${have.size} already there`);
