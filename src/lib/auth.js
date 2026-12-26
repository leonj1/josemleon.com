import { ErrorResponse, UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { authority, clientId, productionOrigin } from './oidc-config.js';

export const siteOrigin = import.meta.env?.VITE_OIDC_ORIGIN || productionOrigin;

const SIGN_IN_FAILED = 'Sign-in could not be completed. Please try again.';
const ACCESS_DENIED = 'This account does not have access to the workspace.';
const SAFE_OAUTH_ERROR = /^[A-Za-z0-9._-]{1,64}$/;
const SAFE_ERROR_NAME = /^[A-Za-z][A-Za-z0-9]+$/;
const JWT_LIKE = /(?:[A-Za-z0-9_-]{8,}\.){2}[A-Za-z0-9_-]{8,}/g;
const LONG_SECRET = /[A-Za-z0-9._~+/-]{20,}/g;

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

export function normalizeIssuer(value) {
  return String(value || '').replace(/\/+$/, '');
}

export function issuersMatch(left, right) {
  const normalizedLeft = normalizeIssuer(left);
  const normalizedRight = normalizeIssuer(right);
  return Boolean(normalizedLeft) && normalizedLeft === normalizedRight;
}

export function isAccessDeniedError(error) {
  return Boolean(error && typeof error === 'object' && error.error === 'access_denied');
}

function safeOauthError(value) {
  return typeof value === 'string' && SAFE_OAUTH_ERROR.test(value) ? value : '';
}

function sanitizeReason(value) {
  if (typeof value !== 'string' || !value) return '';
  const cleaned = value
    .replace(JWT_LIKE, '[redacted]')
    .replace(LONG_SECRET, '[redacted]')
    .replace(/[?&][^\s]*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!cleaned || cleaned === '[redacted]') return '';
  if (/code|state|token|verifier|secret|jwt/i.test(cleaned) && /\[redacted\]/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

/**
 * @param {unknown} error
 * @param {URL} [url]
 */
export function classifySignInError(error, url) {
  if (url?.pathname === '/callback') {
    const oauthError = safeOauthError(url.searchParams.get('error'));
    if (oauthError && oauthError !== 'access_denied') return 'oauth_error:' + oauthError;
    const issuer = url.searchParams.get('iss');
    if (issuer && !issuersMatch(issuer, authority)) return 'issuer_mismatch';
    if (!url.searchParams.get('state')) return 'missing_callback_state';
    if (!oauthError && !url.searchParams.get('code')) return 'missing_callback_code';
  }

  const record = error && typeof error === 'object'
    ? /** @type {{ message?: unknown, code?: unknown, error?: unknown, name?: unknown }} */ (error)
    : {};
  const message = typeof record.message === 'string' ? record.message : String(error || '');
  if (record.code === 'issuer_mismatch' || /unexpected sign-in issuer/i.test(message)) {
    return 'issuer_mismatch';
  }
  if (/no matching state found in storage/i.test(message)) return 'missing_state_in_storage';
  if (/no state in response/i.test(message)) return 'missing_callback_state';
  if (/expected code in response/i.test(message)) return 'missing_callback_code';

  const oauthError = safeOauthError(record.error);
  if (oauthError && oauthError !== 'access_denied') return 'oauth_error:' + oauthError;

  if (typeof record.name === 'string' && record.name !== 'Error' && SAFE_ERROR_NAME.test(record.name)) {
    return record.name;
  }

  return sanitizeReason(message) || 'sign_in_failed';
}

/**
 * @param {unknown} error
 * @param {URL} [url]
 */
export function signInErrorMessage(error, url) {
  if (isAccessDeniedError(error)) return ACCESS_DENIED;
  return SIGN_IN_FAILED + ' (' + classifySignInError(error, url) + ')';
}

/**
 * @param {{ textContent: string, hidden: boolean }} banner
 * @param {unknown} error
 * @param {URL} [url]
 */
export function renderSignInError(banner, error, url) {
  banner.textContent = signInErrorMessage(error, url);
  banner.hidden = false;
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
    // The identity provider publishes a trailing slash on its issuer and
    // repeats that value in the callback `iss` parameter.
    if (issuer && !issuersMatch(issuer, authority)) {
      throw Object.assign(new Error('Unexpected sign-in issuer'), { code: 'issuer_mismatch' });
    }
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

/**
 * @param {Pick<UserManager, 'removeUser'>} manager
 */
async function clearLocalUser(manager) {
  try {
    await manager.removeUser();
  } catch {
    await manager.removeUser();
  }
}

/**
 * End the local OIDC session and, when the provider supports it, the identity
 * session. `signoutRedirect` already calls `removeUser()` before navigating.
 * If the provider has no `end_session_endpoint`, or the redirect cannot start,
 * clear storage and return to the signed-out site. If the stored user cannot
 * be removed, throw so the UI can report the failure instead of restoring it.
 *
 * @param {Pick<UserManager, 'signoutRedirect' | 'removeUser'>} manager
 * @param {Pick<Location, 'replace'>} [nav]
 */
export async function signOut(manager, nav = location) {
  try {
    // oidc-client-ts adds id_token_hint from the stored user, and adds
    // client_id only when that hint is missing. Passing client_id again in
    // extraQueryParams duplicates the field and the provider rejects it.
    await manager.signoutRedirect();
  } catch {
    await clearLocalUser(manager);
    nav.replace('/');
  }
}
