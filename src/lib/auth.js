import { ErrorResponse, UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { authority, clientId, productionOrigin } from './oidc-config.js';

export const siteOrigin = import.meta.env?.VITE_OIDC_ORIGIN || productionOrigin;

export function createUserManager(store = window.sessionStorage) {
  return new UserManager({
    authority,
    client_id: clientId,
    redirect_uri: siteOrigin + '/callback',
    post_logout_redirect_uri: siteOrigin + '/',
    scope: 'openid profile email',
    // This issuer requires an API audience even for identity-only scopes.
    // The existing all-apps grant supplies the audience. We never call the API.
    resource: authority + '/probe/mcp',
    response_type: 'code',
    requestTimeoutInSeconds: 15,
    automaticSilentRenew: false,
    stateStore: new WebStorageStateStore({ store }),
    // The site backend authorizes the account before releasing any tokens.
    metadata: {
      issuer: authority,
      authorization_endpoint: authority + '/authorize',
      token_endpoint: siteOrigin + '/oidc/token',
      end_session_endpoint: authority + '/logout',
    },
  });
}

export function isAccessDeniedError(error) {
  return Boolean(error && typeof error === 'object' && error.error === 'access_denied');
}

export function signInErrorMessage(error) {
  return isAccessDeniedError(error)
    ? 'This account does not have access to the workspace.'
    : 'Sign-in could not be completed. Please try again.';
}

function requestUrl(input) {
  if (typeof input === 'string') return input;
  if (input && typeof input === 'object' && 'url' in input) return String(input.url);
  return String(input);
}

async function withAccessDeniedTokenGuard(run) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const response = await originalFetch(input, init);
    // oidc-client-ts turns a JSON OAuth error into ErrorResponse, but a 403
    // without a parseable `error` field becomes a generic Error. Map every
    // token-endpoint 403 to access_denied so callback matches /oidc/session.
    if (response.status === 403 && requestUrl(input).includes('/oidc/token')) {
      throw new ErrorResponse({ error: 'access_denied' });
    }
    return response;
  };
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function checkSession(user, request) {
  const response = await request('/oidc/session', {
    method: 'POST',
    body: new URLSearchParams({ id_token: user.id_token, access_token: user.access_token }),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  if (response.status === 403) throw new ErrorResponse({ error: 'access_denied' });
  if (!response.ok) throw new Error('Session verification failed');
  const profile = await response.json();
  if (profile.sub !== user.profile.sub) throw new Error('Unexpected account');
  user.profile.name = profile.name;
  user.profile.email = profile.email;
}

/**
 * @param {Pick<UserManager, 'getUser' | 'signinRedirectCallback' | 'removeUser'>} manager
 * @param {URL} url
 * @param {Pick<History, 'replaceState'>} history
 */
export async function restoreSession(manager, url, history, request = fetch) {
  const callback = url.pathname === '/callback';
  // Remove the authorization response before making any further requests.
  if (callback) {
    history.replaceState(null, '', '/');
    const issuer = url.searchParams.get('iss');
    if (issuer && issuer !== authority) throw new Error('Unexpected sign-in issuer');
  }
  try {
    const user = callback
      ? await withAccessDeniedTokenGuard(() => manager.signinRedirectCallback(url.href))
      : await manager.getUser();
    if (!user) return null;
    if (user.expired || !user.profile?.sub || !user.id_token || !user.access_token) {
      await manager.removeUser();
      return null;
    }
    if (callback) history.replaceState(null, '', '/workspace');
    else await checkSession(user, request);
    return user;
  } catch (error) {
    await manager.removeUser();
    throw error;
  }
}
