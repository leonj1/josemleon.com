import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createAuthHandler } from '../server/auth.js';
import { authority, clientId, productionOrigin } from '../src/lib/oidc-config.js';

const keys = await generateKeyPair('RS256');
const jwks = { keys: [{ ...await exportJWK(keys.publicKey), kid: 'test' }] };
const owner = { email: 'leonj1@gmail.com', email_verified: true };
const exchange = {
  grant_type: 'authorization_code', client_id: clientId,
  redirect_uri: productionOrigin + '/callback', code: 'example', code_verifier: 'verifier',
};

async function issue(claims, key = keys.privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const id_token = await new SignJWT({
    iss: authority, aud: clientId, token_use: 'id', sub: 'example', iat: now, exp: now + 300,
    ...claims,
  }).setProtectedHeader({ alg: 'RS256', kid: 'test' }).sign(key);
  return { id_token, access_token: 'access-token' };
}

function backend(tokens, userInfo) {
  const handle = createAuthHandler(productionOrigin, async (url, options) => {
    switch (String(url)) {
      case authority + '/oauth/token':
        assert.deepEqual(Object.fromEntries(options.body), exchange);
        return Response.json(tokens);
      case authority + '/.well-known/jwks.json':
        return Response.json(jwks);
      case authority + '/userinfo':
        assert.equal(options.headers.Authorization, 'Bearer access-token');
        return Response.json(userInfo);
      default:
        throw new Error('Unexpected provider request');
    }
  });
  return async (url, fields) => {
    const req = Object.assign(Readable.from([new URLSearchParams(fields).toString()]), { url, method: 'POST' });
    const result = {};
    await handle(req, {
      writeHead(status, headers) { result.status = status; result.headers = headers; },
      end(body) { result.body = JSON.parse(body); },
    });
    assert.equal(result.headers['Cache-Control'], 'no-store');
    return result;
  };
}

test('releases tokens only after verifying the owner and returns a minimal profile on restore', async () => {
  const tokens = await issue(owner);
  const post = backend(tokens);
  const login = await post('/oidc/token', exchange);
  assert.equal(login.status, 200);
  assert.deepEqual(login.body, tokens);
  const session = await post('/oidc/session', tokens);
  assert.equal(session.status, 200);
  assert.deepEqual(session.body, { sub: 'example', email: owner.email });
});

test('both routes deny other accounts, unverified email and missing email without leaking tokens', async () => {
  for (const claims of [
    { ...owner, email: 'someone@example.org' },
    { ...owner, email: 'leonj1+alias@gmail.com' },
    { ...owner, email_verified: false },
    { ...owner, email_verified: 'true' },
    {},
  ]) {
    const tokens = await issue(claims);
    const post = backend(tokens, { sub: 'example' });
    for (const result of [
      await post('/oidc/token', { ...exchange, ...owner }),
      await post('/oidc/session', { ...tokens, ...owner }),
    ]) {
      assert.equal(result.status, 403);
      assert.deepEqual(result.body, { error: 'access_denied' });
    }
  }
});

test('UserInfo must provide a verified owner email for the same signed subject', async () => {
  const tokens = await issue({});
  const post = backend(tokens, { ...owner, sub: 'example' });
  assert.equal((await post('/oidc/token', exchange)).status, 200);
  assert.equal((await post('/oidc/session', tokens)).status, 200);
  for (const info of [
    { ...owner, sub: 'different' },
    { ...owner, sub: 'example', email_verified: false },
    { ...owner, sub: 'example', email: 'other@example.com' },
  ]) {
    const denied = await backend(tokens, info)('/oidc/token', exchange);
    assert.equal(denied.status, 403);
  }
});

test('rejects invalid signatures, wrong issuer, wrong audience, wrong token type and expired tokens', async () => {
  const other = await generateKeyPair('RS256');
  for (const tokens of [
    await issue(owner, other.privateKey),
    await issue({ ...owner, iss: 'https://example.org' }),
    await issue({ ...owner, aud: 'other-client' }),
    await issue({ ...owner, azp: 'other-client' }),
    await issue({ ...owner, sub: undefined }),
    await issue({ ...owner, token_use: 'access' }),
    await issue({ ...owner, exp: 1 }),
    await issue({ ...owner, exp: undefined }),
  ]) {
    const post = backend(tokens);
    for (const result of [await post('/oidc/token', exchange), await post('/oidc/session', tokens)]) {
      assert.ok([401, 403].includes(result.status));
      assert.deepEqual(Object.keys(result.body), ['error']);
    }
  }
});

test('only accepts a PKCE code exchange for this site', async () => {
  const post = backend(await issue(owner));
  for (const invalid of [
    { client_id: 'other' }, { grant_type: 'refresh_token' },
    { redirect_uri: 'https://example.org/callback' }, { code_verifier: '' },
  ]) {
    assert.equal((await post('/oidc/token', { ...exchange, ...invalid })).status, 400);
  }
});
