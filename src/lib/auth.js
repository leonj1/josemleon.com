import { UserManager, WebStorageStateStore } from 'oidc-client-ts';

const authority = 'https://identity-provider-rs-production.up.railway.app';
export const siteOrigin = import.meta.env?.VITE_OIDC_ORIGIN || 'https://josemleon.com';

export function createUserManager(store = window.sessionStorage) {
  return new UserManager({
    authority,
    client_id: 'hyJSo_MYWjfR4VSRALwgkG4lrf7-D48Bf5dkGYq8JTQ',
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
    // Discovery and token responses lack CORS headers. Only the code exchange
    // needs a same-origin proxy. The browser navigates to the other endpoints.
    metadata: {
      issuer: authority,
      authorization_endpoint: authority + '/authorize',
      token_endpoint: siteOrigin + '/oidc/token',
      end_session_endpoint: authority + '/logout',
    },
  });
}

/**
 * @param {Pick<UserManager, 'getUser' | 'signinRedirectCallback' | 'removeUser'>} manager
 * @param {URL} url
 * @param {Pick<History, 'replaceState'>} history
 */
export async function restoreSession(manager, url, history) {
  const callback = url.pathname === '/callback';
  // Remove the authorization response before making any further requests.
  if (callback) {
    history.replaceState(null, '', '/');
    const issuer = url.searchParams.get('iss');
    if (issuer && issuer !== authority) throw new Error('Unexpected sign-in issuer');
  }
  const user = callback
    ? await manager.signinRedirectCallback(url.href)
    : await manager.getUser();

  if (user && (user.expired || !user.profile?.sub)) {
    await manager.removeUser();
    return null;
  }
  if (callback && user) history.replaceState(null, '', '/workspace');
  return user;
}
