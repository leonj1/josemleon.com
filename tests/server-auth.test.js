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
  redirect_uri: productionOrigin + '/callback', code: 'secret-auth-code', code_verifier: 'secret-pkce-verifier',
};

async function issue(claims, key = keys.privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const id_token = await new SignJWT({
    iss: authority, aud: clientId, token_use: 'id', sub: 'example', iat: now, exp: now + 300,
    ...claims,
  }).setProtectedHeader({ alg: 'RS256', kid: 'test' }).sign(key);
  return { id_token, access_token: 'secret-access-token' };
}

function backend(tokens, userInfo, provider = {}) {
  const handle = createAuthHandler(productionOrigin, async (url, options) => {
    switch (String(url)) {
      case authority + '/oauth/token':
        if (provider.token) return provider.token(options);
        assert.deepEqual(Object.fromEntries(options.body), exchange);
        return Response.json(tokens);
      case authority + '/.well-known/jwks.json':
        return Response.json(jwks);
      case authority + '/userinfo':
        if (provider.userInfo) return provider.userInfo(options);
        assert.equal(options.headers.Authorization, 'Bearer secret-access-token');
        return Response.json(userInfo);
      default:
        throw new Error('Unexpected provider request');
    }
  });
  return async (url, fields, method = 'POST') => {
    const body = fields == null ? '' : typeof fields === 'string' ? fields : new URLSearchParams(fields).toString();
    const req = Object.assign(Readable.from([body]), { url, method });
    const result = {};
    await handle(req, {
      writeHead(status, headers) { result.status = status; result.headers = headers; },
      end(payload) { result.body = JSON.parse(payload); },
    });
    assert.equal(result.headers['Cache-Control'], 'no-store');
    return result;
  };
}

async function captureLogs(run) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => { lines.push(args.map(String).join(' ')); };
  try {
    const result = await run();
    return { result, logs: lines.map(line => JSON.parse(line)) };
  } finally {
    console.error = original;
  }
}

function assertNoSecrets(logs, tokens = {}) {
  const serialized = JSON.stringify(logs);
  for (const secret of [
    tokens.id_token, tokens.access_token, exchange.code, exchange.code_verifier, 'secret-access-token',
  ].filter(Boolean)) {
    assert.equal(serialized.includes(secret), false, 'logged a secret value');
  }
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

test('accepts ID tokens whose issuer matches the discovery document trailing slash', async () => {
  const tokens = await issue({ ...owner, iss: authority + '/' });
  const post = backend(tokens);
  assert.equal((await post('/oidc/token', exchange)).status, 200);
  assert.equal((await post('/oidc/session', tokens)).status, 200);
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

test('logs malformed token requests without recording codes or verifiers', async () => {
  const post = backend(await issue(owner));
  const { result, logs } = await captureLogs(() => post('/oidc/token', {
    ...exchange, client_id: 'other', code_verifier: '',
  }));
  assert.equal(result.status, 400);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].source, 'site-auth');
  assert.equal(logs[0].route, '/oidc/token');
  assert.equal(logs[0].reason, 'invalid_request');
  assert.deepEqual(logs[0].missing, ['code_verifier']);
  assert.equal(logs[0].client_id_ok, false);
  assertNoSecrets(logs);
});

test('logs upstream token exchange status and OAuth error details', async () => {
  const tokens = await issue(owner);
  const post = backend(tokens, undefined, {
    token: async () => Response.json({
      error: 'invalid_grant',
      error_description: 'code expired ' + tokens.id_token,
    }, { status: 400 }),
  });
  const { result, logs } = await captureLogs(() => post('/oidc/token', exchange));
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, { error: 'invalid_grant' });
  assert.equal(logs[0].reason, 'token_exchange_failed');
  assert.equal(logs[0].status, 400);
  assert.equal(logs[0].oauth_error, 'invalid_grant');
  assert.match(logs[0].oauth_error_description, /code expired/);
  assertNoSecrets(logs, tokens);
});

test('logs jwtVerify failures with code, name and message', async () => {
  const other = await generateKeyPair('RS256');
  const tokens = await issue(owner, other.privateKey);
  const post = backend(tokens);
  const { result, logs } = await captureLogs(() => post('/oidc/session', tokens));
  assert.equal(result.status, 401);
  assert.equal(logs[0].reason, 'jwt_verify_failed');
  assert.equal(logs[0].route, '/oidc/session');
  assert.equal(typeof logs[0].name, 'string');
  assert.equal(typeof logs[0].code, 'string');
  assert.equal(typeof logs[0].message, 'string');
  assertNoSecrets(logs, tokens);
});

test('logs which authorization claim check failed', async () => {
  const cases = [
    [{ ...owner, token_use: 'access' }, 'token_use'],
    [{ ...owner, azp: 'other-client' }, 'azp'],
    [{ ...owner, email: 'someone@example.org' }, 'email'],
    [{ ...owner, email_verified: false }, 'email_verified'],
  ];
  for (const [claims, check] of cases) {
    const tokens = await issue(claims);
    const { result, logs } = await captureLogs(() => backend(tokens)('/oidc/session', tokens));
    assert.equal(result.status, 403);
    assert.equal(logs[0].reason, 'claim_check_failed');
    assert.equal(logs[0].check, check);
    assertNoSecrets(logs, tokens);
  }
});

test('logs UserInfo fallback status and the remaining authorization failure', async () => {
  const tokens = await issue({});
  const denied = backend(tokens, undefined, {
    userInfo: async () => Response.json({ error: 'invalid_token' }, { status: 401 }),
  });
  const http = await captureLogs(() => denied('/oidc/token', exchange));
  assert.equal(http.result.status, 403);
  assert.equal(http.logs[0].reason, 'userinfo_http_error');
  assert.equal(http.logs[0].status, 401);
  assert.equal(http.logs[0].oauth_error, 'invalid_token');
  assertNoSecrets(http.logs, tokens);

  const mismatch = backend(tokens, { ...owner, sub: 'different' });
  const sub = await captureLogs(() => mismatch('/oidc/session', tokens));
  assert.equal(sub.result.status, 403);
  assert.equal(sub.logs[0].reason, 'userinfo_check_failed');
  assert.equal(sub.logs[0].check, 'sub');
  assertNoSecrets(sub.logs, tokens);
});

test('logs missing session tokens, rejected methods and oversized bodies', async () => {
  const tokens = await issue(owner);
  const post = backend(tokens);

  const missing = await captureLogs(() => post('/oidc/session', { id_token: tokens.id_token }));
  assert.equal(missing.result.status, 401);
  assert.equal(missing.logs[0].reason, 'missing_tokens');
  assert.equal(missing.logs[0].has_id_token, true);
  assert.equal(missing.logs[0].has_access_token, false);
  assertNoSecrets(missing.logs, tokens);

  const method = await captureLogs(() => post('/oidc/token', exchange, 'GET'));
  assert.equal(method.result.status, 405);
  assert.equal(method.logs[0].reason, 'method_not_allowed');

  const large = await captureLogs(() => post('/oidc/session', 'x'.repeat(16385)));
  assert.equal(large.result.status, 413);
  assert.equal(large.logs[0].reason, 'body_too_large');
});
