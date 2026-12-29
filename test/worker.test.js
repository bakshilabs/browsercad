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
