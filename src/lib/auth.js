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
      ? await manager.signinRedirectCallback(url.href)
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
