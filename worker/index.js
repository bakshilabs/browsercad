// Cloudflare Worker: serves the built app and a small per-user project API.
// Sign-in is done by Cloudflare Access in front of this Worker; every API request
// must carry an Access token, which is verified here before anything is read or written.
import { createRemoteJWKSet, jwtVerify } from 'jose';

const MAX_BODY = 1_900_000;          // D1 rows are limited to 2 MB
const VERSION_EVERY = 5 * 60 * 1000; // at most one stored version per 5 minutes
const VERSION_LIMIT = 100;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

let jwks = null, jwksFor = '';

/** Returns the signed-in person's email, or null. Fails closed if Access is not configured. */
export async function authenticate(request, env, keys = null) {
  // Local development only: `wrangler dev` reads DEV_USER from .dev.vars, which is never deployed.
  if (env.DEV_USER) return String(env.DEV_USER).toLowerCase();
  if (!env.TEAM_DOMAIN || !env.POLICY_AUD) return null;
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return null;
  if (jwksFor !== env.TEAM_DOMAIN) {
    jwks = createRemoteJWKSet(new URL(`${env.TEAM_DOMAIN}/cdn-cgi/access/certs`));
    jwksFor = env.TEAM_DOMAIN;
  }
  try {
    const { payload } = await jwtVerify(token, keys ?? jwks, { issuer: env.TEAM_DOMAIN, audience: env.POLICY_AUD, algorithms: ['RS256'] });
    return typeof payload.email === 'string' && payload.email ? payload.email.toLowerCase() : null;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/models/')) return asset(url.pathname.slice(8), request, env);
    if (url.pathname.startsWith('/lib/')) return asset(url.pathname.slice(1), request, env);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      const user = await authenticate(request, env);
      if (!user) return json({ error: 'not signed in' }, 401);
      // Changes must come from the app itself, not from a form or link on another site.
      if (request.method !== 'GET') {
        const origin = request.headers.get('origin');
        if (request.headers.get('x-browsercad') !== '1' || (origin && origin !== url.origin)) return json({ error: 'forbidden' }, 403);
      }
      return await route(request, url, env, user);
    } catch (err) {
      console.error(err);
      return json({ error: 'server error' }, 500);
    }
  },
};

async function route(request, url, env, owner) {
  const db = env.DB;
  const parts = url.pathname.slice(5).split('/').filter(Boolean); // after "/api/"
  const method = request.method;

  if (parts[0] === 'me' && method === 'GET') return json({ email: owner });
  if (parts[0] !== 'projects') return json({ error: 'not found' }, 404);

  if (parts.length === 1 && method === 'GET') {
    const { results } = await db.prepare(
      'SELECT id, name, revision, updated_at AS updatedAt, deleted_at IS NOT NULL AS deleted FROM projects WHERE owner = ? ORDER BY updated_at DESC',
    ).bind(owner).all();
    return json({ projects: results.map((r) => ({ ...r, deleted: !!r.deleted })) });
  }

  const id = parts[1];
  if (!id || !ID.test(id)) return json({ error: 'bad project id' }, 400);
  const current = () => db.prepare('SELECT name, data, revision, updated_at AS updatedAt, deleted_at AS deletedAt FROM projects WHERE owner = ? AND id = ?').bind(owner, id).first();

  if (parts.length === 2 && method === 'GET') {
    const row = await current();
    if (!row || row.deletedAt) return json({ error: 'not found' }, 404);
    return json({ id, name: row.name, revision: row.revision, updatedAt: row.updatedAt, data: JSON.parse(row.data) });
  }

  if (parts.length === 2 && method === 'PUT') {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'project too large' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'bad json' }, 400); }
    if (!body || typeof body.data !== 'object' || body.data === null || !Array.isArray(body.data.walls)) return json({ error: 'bad project' }, 400);
    const name = String(body.name ?? 'Untitled house').slice(0, 120);
    const base = Number(body.baseRevision) || 0;
    const now = Date.now();
    const data = JSON.stringify(body.data);
    const row = await current();

    if (!row) {
      if (base !== 0) return json({ error: 'conflict', revision: 0 }, 409);
      // INSERT fails on the primary key if another device created it first.
      try {
        await db.batch([
          db.prepare('INSERT INTO projects (owner, id, name, data, revision, updated_at) VALUES (?, ?, ?, ?, 1, ?)').bind(owner, id, name, data, now),
          db.prepare('INSERT INTO versions (owner, project_id, at, revision, data) VALUES (?, ?, ?, 1, ?)').bind(owner, id, now, data),
        ]);
      } catch { return json({ error: 'conflict', revision: 1 }, 409); }
      return json({ id, revision: 1, updatedAt: now });
    }

    if (row.deletedAt || row.revision !== base) return json({ error: 'conflict', revision: row.revision, deleted: !!row.deletedAt }, 409);
    // Compare-and-swap on the revision so two devices can never both win.
    const res = await db.prepare('UPDATE projects SET name = ?, data = ?, revision = revision + 1, updated_at = ? WHERE owner = ? AND id = ? AND revision = ? AND deleted_at IS NULL')
      .bind(name, data, now, owner, id, base).run();
    if (!res.meta.changes) return json({ error: 'conflict', revision: row.revision + 1 }, 409);

    const last = await db.prepare('SELECT at FROM versions WHERE owner = ? AND project_id = ? ORDER BY at DESC LIMIT 1').bind(owner, id).first();
    if (!last || now - last.at >= VERSION_EVERY) {
      await db.batch([
        db.prepare('INSERT INTO versions (owner, project_id, at, revision, data) VALUES (?, ?, ?, ?, ?)').bind(owner, id, now, base + 1, data),
        db.prepare('DELETE FROM versions WHERE owner = ? AND project_id = ? AND vid NOT IN (SELECT vid FROM versions WHERE owner = ? AND project_id = ? ORDER BY at DESC LIMIT ?)')
          .bind(owner, id, owner, id, VERSION_LIMIT),
      ]);
    }
    return json({ id, revision: base + 1, updatedAt: now });
  }

  if (parts.length === 2 && method === 'DELETE') {
    await db.prepare('UPDATE projects SET deleted_at = ?, revision = revision + 1, updated_at = ? WHERE owner = ? AND id = ? AND deleted_at IS NULL')
      .bind(Date.now(), Date.now(), owner, id).run();
    return json({ ok: true });
  }

  if (parts[2] === 'versions' && method === 'GET') {
    if (parts.length === 3) {
      const { results } = await db.prepare('SELECT vid, at, revision, length(data) AS size FROM versions WHERE owner = ? AND project_id = ? ORDER BY at DESC').bind(owner, id).all();
      return json({ versions: results });
    }
    const v = await db.prepare('SELECT at, data FROM versions WHERE owner = ? AND project_id = ? AND vid = ?').bind(owner, id, Number(parts[3])).first();
    return v ? json({ at: v.at, data: JSON.parse(v.data) }) : json({ error: 'not found' }, 404);
  }

  return json({ error: 'not found' }, 404);
}

/** Library models (/models/x.glb) and their pictures (/lib/x.webp) are kept in D1. */
async function asset(name, request, env) {
  if (request.method !== 'GET' || !/^(lib\/)?[\w.-]+\.(glb|webp)$/.test(name)) return new Response('Not found', { status: 404 });
  const head = await env.DB.prepare('SELECT etag, type FROM assets WHERE path = ?').bind(name).first();
  if (!head) return new Response('Not found', { status: 404 });
  const headers = { etag: `"${head.etag}"`, 'cache-control': 'private, max-age=604800', 'content-type': head.type };
  if (request.headers.get('if-none-match') === headers.etag) return new Response(null, { status: 304, headers });
  const row = await env.DB.prepare('SELECT body FROM assets WHERE path = ?').bind(name).first();
  return new Response(new Uint8Array(row.body), { headers });
}
