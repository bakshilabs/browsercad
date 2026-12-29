import test from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, generateKeyPair, exportJWK, createLocalJWKSet } from 'jose';
import { authenticate } from '../worker/index.js';

const TEAM = 'https://example-team.cloudflareaccess.com';
const AUD = 'aud-tag-of-this-app';
const env = { TEAM_DOMAIN: TEAM, POLICY_AUD: AUD };

const { publicKey, privateKey } = await generateKeyPair('RS256');
const other = await generateKeyPair('RS256');
const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });
const token = (claims, { key = privateKey, exp = '5m' } = {}) =>
  new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(claims.iss ?? TEAM).setAudience(claims.aud ?? AUD).setExpirationTime(exp).sign(key);
const req = (t) => new Request('https://app.example/api/me', { headers: t ? { 'Cf-Access-Jwt-Assertion': t } : {} });

test('a valid Access token yields the lower-cased email', async () => {
  assert.equal(await authenticate(req(await token({ email: 'Me@Example.com' })), env, keys), 'me@example.com');
});

test('requests are refused without a token, or when Access is not configured', async () => {
  assert.equal(await authenticate(req(null), env, keys), null);
  assert.equal(await authenticate(req(await token({ email: 'me@example.com' })), { TEAM_DOMAIN: '', POLICY_AUD: '' }, keys), null);
});

test('tokens for another app, issuer or key, expired tokens and tokens without email are refused', async () => {
  assert.equal(await authenticate(req(await token({ email: 'a@b.c', aud: 'another-app' })), env, keys), null);
  assert.equal(await authenticate(req(await token({ email: 'a@b.c', iss: 'https://evil.cloudflareaccess.com' })), env, keys), null);
  assert.equal(await authenticate(req(await token({ email: 'a@b.c' }, { key: other.privateKey })), env, keys), null);
  assert.equal(await authenticate(req(await token({ email: 'a@b.c' }, { exp: Math.floor(Date.now() / 1000) - 60 })), env, keys), null);
  assert.equal(await authenticate(req(await token({ sub: 'no-email' })), env, keys), null);
});

// ---- API against an in-memory SQLite standing in for D1 ---------------------------------------
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { route } from '../worker/index.js';

function fakeD1() {
  const sql = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).sort()) sql.exec(readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
  const stmt = (text, args = []) => ({
    bind: (...a) => stmt(text, a.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v))),
    first: async () => sql.prepare(text).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(text).all(...args) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }),
  });
  return { prepare: (text) => stmt(text), batch: async (list) => { for (const s of list) await s.run(); } };
}
const call = (db, owner, method, path, body, headers = {}) =>
  route(new Request('https://app.example/api' + path, { method, body, headers }), new URL('https://app.example/api' + path), { DB: db }, owner);

test('a project made of storeys is accepted and read back', async () => {
  const db = fakeD1();
  const data = { version: 2, settings: { name: 'H' }, levels: [{ id: 'a', name: 'Ground floor', walls: [], openings: [], items: [], dims: [], notes: [] }], sections: [] };
  const put = await call(db, 'me@example.com', 'PUT', '/projects/p1', JSON.stringify({ name: 'H', baseRevision: 0, data }));
  assert.equal(put.status, 200);
  assert.deepEqual((await (await call(db, 'me@example.com', 'GET', '/projects/p1')).json()).data, data);
  assert.equal((await call(db, 'me@example.com', 'PUT', '/projects/p2', JSON.stringify({ data: { nothing: 1 } }))).status, 400);
});

test('an imported model is stored in chunks, read back whole, and private to its owner', async () => {
  const db = fakeD1();
  const file = new Uint8Array(3_200_000).map((_, i) => (i * 7) % 251);
  const CH = 1_400_000;
  for (let i = 0; i * CH < file.length; i++) assert.equal((await call(db, 'a@x.io', 'PUT', `/models/m1/glb/${i}`, file.slice(i * CH, (i + 1) * CH))).status, 200);
  await call(db, 'a@x.io', 'PUT', '/models/m1/plan', new Uint8Array([1, 2, 3]), { 'content-type': 'image/webp' });
  assert.deepEqual((await (await call(db, 'a@x.io', 'GET', '/models')).json()).models, []); // not listed until described
  assert.equal((await call(db, 'a@x.io', 'PUT', '/models/m1', JSON.stringify({ name: 'Sofa', w: 2, d: 1, h: 0.8, chunks: 3, size: file.length }))).status, 200);
  const list = (await (await call(db, 'a@x.io', 'GET', '/models')).json()).models;
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Sofa');
  const back = new Uint8Array(await (await call(db, 'a@x.io', 'GET', '/models/m1/glb')).arrayBuffer());
  assert.equal(back.length, file.length);
  assert.ok(back.every((v, i) => v === file[i]));
  assert.equal((await call(db, 'a@x.io', 'GET', '/models/m1/plan')).headers.get('content-type'), 'image/webp');
  assert.equal((await call(db, 'b@x.io', 'GET', '/models/m1/glb')).status, 404);
  assert.deepEqual((await (await call(db, 'b@x.io', 'GET', '/models')).json()).models, []);
  assert.equal((await call(db, 'a@x.io', 'PUT', '/models/m1/glb/0', new Uint8Array(1_600_000))).status, 413);
  await call(db, 'a@x.io', 'DELETE', '/models/m1');
  assert.equal((await call(db, 'a@x.io', 'GET', '/models/m1/glb')).status, 404);
});
