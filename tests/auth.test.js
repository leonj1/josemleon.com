import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InMemoryWebStorage, OidcClient } from 'oidc-client-ts';
import { createUserManager, restoreSession } from '../src/lib/auth.js';
import { FakeHistory } from './fake-history.js';

const site = 'https://josemleon.com';
const issuer = 'https://identity-provider-rs-production.up.railway.app';
const user = {
  profile: { sub: 'example' }, expired: false,
  id_token: 'id-token', access_token: 'access-token',
};

test('requests a public PKCE code for the registered site and identity scopes', async () => {
  const manager = createUserManager(new InMemoryWebStorage());
  const client = new OidcClient(manager.settings);
  const request = await client.createSigninRequest({ nonce: crypto.randomUUID() });
  const url = new URL(request.url);
  assert.equal(url.origin + url.pathname, issuer + '/authorize');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('redirect_uri'), site + '/callback');
  assert.equal(url.searchParams.get('scope'), 'openid profile email');
  assert.equal(url.searchParams.get('resource'), issuer + '/probe/mcp');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(url.searchParams.get('code_challenge'));
  assert.ok(url.searchParams.get('state'));
  assert.equal(manager.settings.client_secret, undefined);
  assert.equal(manager.settings.post_logout_redirect_uri, site + '/');
  assert.equal(await manager.metadataService.getTokenEndpoint(), site + '/oidc/token');
});

test('cleans the callback URL before exchanging the code and opens the workspace', async () => {
  const url = new URL('/callback?code=example&state=example&iss=' + issuer, site);
  const history = new FakeHistory();
  const manager = {
    async signinRedirectCallback(href) {
      assert.equal(href, url.href);
      assert.equal(history.replacements[0].url, '/');
      return user;
    },
  };
  assert.equal(await restoreSession(manager, url, history), user);
  assert.equal(history.replacements.at(-1).url, '/workspace');
});

test('a failed callback leaves the public URL and never opens the workspace', async () => {
  const history = new FakeHistory();
  const manager = createUserManager(new InMemoryWebStorage());
  const url = new URL('/callback?error=access_denied&state=missing', site);
  await assert.rejects(restoreSession(manager, url, history), /state/i);
  assert.deepEqual(history.replacements.map(entry => entry.url), ['/']);
  assert.equal(await manager.getUser(), null);
});

test('rejects a response from an unexpected issuer before the code exchange', async () => {
  const url = new URL('/callback?code=test&iss=https://example.org', site);
  await assert.rejects(restoreSession({}, url, new FakeHistory()), /issuer/);
});

test('rechecks a stored session on the backend without changing the requested page', async () => {
  const history = new FakeHistory();
  const stored = structuredClone(user);
  const manager = { getUser: async () => stored };
  const request = async (url, { method, body }) => {
    assert.equal(url, '/oidc/session');
    assert.equal(method, 'POST');
    assert.deepEqual(Object.fromEntries(body), { id_token: user.id_token, access_token: user.access_token });
    return Response.json({ sub: 'example', name: 'Owner' });
  };
  assert.equal(await restoreSession(manager, new URL('/workspace', site), history, request), stored);
  assert.equal(stored.profile.name, 'Owner');
  assert.deepEqual(history.replacements, []);
});

test('clears stored logins on denial, verification failure or a subject mismatch', async () => {
  for (const request of [
    async () => new Response(null, { status: 403 }),
    async () => { throw new Error('offline'); },
    async () => Response.json({ sub: 'someone-else' }),
  ]) {
    let removed = false;
    const manager = {
      getUser: async () => user,
      removeUser: async () => { removed = true; },
    };
    await assert.rejects(restoreSession(manager, new URL('/workspace', site), new FakeHistory(), request));
    assert.equal(removed, true);
  }
});

test('a denied token exchange clears any prior login and stays on the portfolio', async () => {
  const history = new FakeHistory();
  let removed = false;
  const manager = {
    signinRedirectCallback: async () => { throw new Error('access_denied'); },
    removeUser: async () => { removed = true; },
  };
  await assert.rejects(restoreSession(manager, new URL('/callback', site), history), /access_denied/);
  assert.equal(removed, true);
  assert.deepEqual(history.replacements.map(entry => entry.url), ['/']);
});

test('removes expired sessions and sessions missing an identity', async () => {
  for (const stored of [{ ...user, expired: true }, { ...user, profile: {} }, { ...user, id_token: '' }]) {
    let removed = false;
    const manager = {
      getUser: async () => stored,
      removeUser: async () => { removed = true; },
    };
    assert.equal(await restoreSession(manager, new URL(site), new FakeHistory()), null);
    assert.equal(removed, true);
  }
});
