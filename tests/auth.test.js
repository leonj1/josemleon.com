import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ErrorResponse, InMemoryWebStorage, OidcClient } from 'oidc-client-ts';
import {
  classifySignInError, createUserManager, renderSignInError, restoreSession, signInErrorMessage, signOut,
} from '../src/lib/auth.js';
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

test('accepts the identity provider callback issuer that includes a trailing slash', async () => {
  const url = new URL('/callback?code=example&state=example&iss=' + issuer + '/', site);
  let exchanged = false;
  const manager = {
    async signinRedirectCallback(href) {
      exchanged = true;
      assert.equal(href, url.href);
      return user;
    },
  };
  assert.equal(await restoreSession(manager, url, new FakeHistory()), user);
  assert.equal(exchanged, true);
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

test('session restore maps HTTP 403 to access_denied', async () => {
  const manager = {
    getUser: async () => user,
    removeUser: async () => {},
  };
  await assert.rejects(
    restoreSession(manager, new URL('/workspace', site), new FakeHistory(), async () => new Response(null, { status: 403 })),
    error => error.error === 'access_denied' && signInErrorMessage(error) === 'This account does not have access to the workspace.',
  );
});

test('a denied token exchange clears any prior login and stays on the portfolio', async () => {
  const history = new FakeHistory();
  let removed = false;
  const manager = {
    signinRedirectCallback: async () => { throw new ErrorResponse({ error: 'access_denied' }); },
    removeUser: async () => { removed = true; },
  };
  await assert.rejects(
    restoreSession(manager, new URL('/callback', site), history),
    error => error.error === 'access_denied',
  );
  assert.equal(removed, true);
  assert.deepEqual(history.replacements.map(entry => entry.url), ['/']);
});

async function callbackAgainstTokenResponse(response) {
  const store = new InMemoryWebStorage();
  const manager = createUserManager(store);
  const client = new OidcClient(manager.settings);
  const request = await client.createSigninRequest({ nonce: 'n' });
  const state = new URL(request.url).searchParams.get('state');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/oidc/token')) return response();
    throw new Error('unexpected fetch ' + url);
  };
  try {
    return await restoreSession(
      manager,
      new URL('/callback?code=abc&state=' + state, site),
      new FakeHistory(),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('oidc-client-ts parses JSON 403/401/400 token errors, and callback 403 stays access_denied', async () => {
  await assert.rejects(
    callbackAgainstTokenResponse(() => Response.json({ error: 'access_denied' }, { status: 403 })),
    error => error.error === 'access_denied'
      && signInErrorMessage(error) === 'This account does not have access to the workspace.',
  );
  await assert.rejects(
    callbackAgainstTokenResponse(() => new Response('', { status: 403, headers: { 'Content-Type': 'application/json' } })),
    error => error.error === 'access_denied'
      && signInErrorMessage(error) === 'This account does not have access to the workspace.',
  );
  await assert.rejects(
    callbackAgainstTokenResponse(() => Response.json({ error: 'invalid_token' }, { status: 401 })),
    error => error.error === 'invalid_token'
      && signInErrorMessage(error) === 'Sign-in could not be completed. Please try again. (oauth_error:invalid_token)',
  );
  await assert.rejects(
    callbackAgainstTokenResponse(() => Response.json({ error: 'invalid_grant' }, { status: 400 })),
    error => error.error === 'invalid_grant'
      && signInErrorMessage(error) === 'Sign-in could not be completed. Please try again. (oauth_error:invalid_grant)',
  );
});

test('classifies callback failures without exposing codes, state or tokens', async () => {
  const secretCode = 'super-secret-auth-code-value';
  const secretState = 'super-secret-oidc-state-value';
  const jwt = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.signature';

  assert.equal(
    classifySignInError(new Error('No matching state found in storage'), new URL('/callback?code=' + secretCode + '&state=' + secretState, site)),
    'missing_state_in_storage',
  );
  assert.equal(
    classifySignInError(new Error('No state in response'), new URL('/callback?code=' + secretCode, site)),
    'missing_callback_state',
  );
  assert.equal(
    classifySignInError(new Error('Expected code in response'), new URL('/callback?state=' + secretState, site)),
    'missing_callback_code',
  );
  assert.equal(
    classifySignInError(new Error('Unexpected sign-in issuer'), new URL('/callback?code=' + secretCode + '&state=' + secretState + '&iss=https://example.org', site)),
    'issuer_mismatch',
  );
  assert.equal(
    classifySignInError(new Error('ignored'), new URL('/callback?error=invalid_target&state=' + secretState, site)),
    'oauth_error:invalid_target',
  );
  assert.equal(
    classifySignInError({ error: 'invalid_grant', message: 'token ' + jwt }, undefined),
    'oauth_error:invalid_grant',
  );

  const leaked = classifySignInError(new Error('failed ' + secretCode + ' ' + jwt), undefined);
  assert.equal(leaked.includes(secretCode), false);
  assert.equal(leaked.includes(jwt), false);
  assert.equal(leaked.includes(secretState), false);
});

test('renders a non-sensitive diagnostic in the sign-in error banner', async () => {
  const banner = { textContent: '', hidden: true };
  const url = new URL('/callback?code=secret-code&state=secret-state', site);
  renderSignInError(banner, new Error('No matching state found in storage'), url);
  assert.equal(banner.hidden, false);
  assert.equal(
    banner.textContent,
    'Sign-in could not be completed. Please try again. (missing_state_in_storage)',
  );
  assert.equal(banner.textContent.includes('secret-code'), false);
  assert.equal(banner.textContent.includes('secret-state'), false);

  renderSignInError(banner, { error: 'access_denied' }, url);
  assert.equal(banner.textContent, 'This account does not have access to the workspace.');
});

test('builds a provider logout redirect back to the registered site', async () => {
  const manager = createUserManager(new InMemoryWebStorage());
  const client = new OidcClient(manager.settings);
  const withHint = new URL((await client.createSignoutRequest({ id_token_hint: 'id-token' })).url);
  assert.equal(withHint.origin + withHint.pathname, issuer + '/logout');
  assert.equal(withHint.searchParams.get('post_logout_redirect_uri'), site + '/');
  assert.equal(withHint.searchParams.get('id_token_hint'), 'id-token');
  assert.deepEqual(withHint.searchParams.getAll('client_id'), []);

  const withoutHint = new URL((await client.createSignoutRequest({})).url);
  assert.equal(withoutHint.searchParams.get('post_logout_redirect_uri'), site + '/');
  assert.deepEqual(withoutHint.searchParams.getAll('client_id'), [manager.settings.client_id]);
  assert.equal(await manager.metadataService.getEndSessionEndpoint(), issuer + '/logout');
});

test('sign-out redirects through the provider and keeps the local session until then', async () => {
  let redirected = false;
  const manager = {
    signoutRedirect: async (args) => {
      redirected = true;
      assert.equal(args, undefined);
    },
    removeUser: async () => { throw new Error('removeUser should wait for the redirect path'); },
  };
  await signOut(manager, { replace: () => { throw new Error('should not fall back'); } });
  assert.equal(redirected, true);
});

test('sign-out falls back to a local session clear when provider logout cannot start', async () => {
  for (const failure of [
    new Error('No end session endpoint'),
    new Error('logout unavailable'),
  ]) {
    let removed = false;
    let replaced;
    const manager = {
      signoutRedirect: async () => { throw failure; },
      removeUser: async () => { removed = true; },
    };
    await signOut(manager, { replace: (url) => { replaced = url; } });
    assert.equal(removed, true);
    assert.equal(replaced, '/');
  }
});

test('sign-out retries a failed local session clear before returning home', async () => {
  let attempts = 0;
  let replaced;
  const manager = {
    signoutRedirect: async () => { throw new Error('No end session endpoint'); },
    removeUser: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('storage blocked');
    },
  };
  await signOut(manager, { replace: (url) => { replaced = url; } });
  assert.equal(attempts, 2);
  assert.equal(replaced, '/');
});

test('sign-out reports a local session clear that still fails after retry', async () => {
  let attempts = 0;
  const manager = {
    signoutRedirect: async () => { throw new Error('No end session endpoint'); },
    removeUser: async () => {
      attempts += 1;
      throw new Error('storage blocked');
    },
  };
  await assert.rejects(
    signOut(manager, { replace: () => { throw new Error('should not return home'); } }),
    /storage blocked/,
  );
  assert.equal(attempts, 2);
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
