// Must run before the site reads location on load.
import './lib/legacy-redirect.js';
import './style.css';
import './workspace.css';
import { createUserManager, renderSignInError, restoreSession, signOut, siteOrigin } from './lib/auth.js';
import { startSite } from './lib/site.js';

const loading = document.getElementById('loading');
const message = document.getElementById('auth-message');

function showMessage(text) {
  message.textContent = text;
  message.hidden = false;
}

/**
 * @param {import('oidc-client-ts').UserManager} manager
 * @param {import('oidc-client-ts').User} user
 */
function showWorkspace(manager, user) {
  document.title = 'Workspace — Jose M. Leon';
  document.getElementById('account-name').textContent = user.profile.name || user.profile.email || 'Signed in';
  const workspace = document.getElementById('workspace');
  const buttons = Array.from(workspace.querySelectorAll('nav button'));
  buttons.forEach(button => {
    button.addEventListener('click', () => {
      for (const item of buttons) {
        const active = item === button;
        if (active) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
        document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
      }
    });
  });
  document.getElementById('logout').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    if (button instanceof HTMLButtonElement) button.disabled = true;
    try {
      await signOut(manager);
    } catch {
      showMessage('Could not sign out. Allow browser storage and try again.');
    } finally {
      if (button instanceof HTMLButtonElement) button.disabled = false;
    }
  });
  workspace.hidden = false;
}

/**
 * @param {import('oidc-client-ts').UserManager | undefined} manager
 * @param {import('oidc-client-ts').User | null} user
 */
async function showPortfolio(manager, user) {
  if (location.pathname === '/workspace') {
    history.replaceState(null, '', '/');
    if (message.hidden) showMessage('Sign in to open your workspace.');
  }
  const app = document.getElementById('app');
  startSite(app, { signedIn: Boolean(user) });
  app.addEventListener('click', async (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const logout = target.closest('#sign-out, #sign-out-mobile');
    if (logout instanceof HTMLButtonElement) {
      if (!manager) {
        location.replace('/');
        return;
      }
      logout.disabled = true;
      try {
        await signOut(manager);
      } catch {
        showMessage('Could not sign out. Allow browser storage and try again.');
      } finally {
        logout.disabled = false;
      }
      return;
    }
    const login = target.closest('#login, #login-mobile');
    if (!(login instanceof HTMLButtonElement)) return;
    if (user) return location.assign('/workspace');
    if (location.origin !== siteOrigin) {
      showMessage('Google sign-in is available at ' + siteOrigin + '.');
      return;
    }
    if (!manager) {
      showMessage('Allow browser storage and reload the page to sign in.');
      return;
    }
    login.disabled = true;
    try {
      await manager.signinRedirect({ nonce: crypto.randomUUID() });
    } catch {
      showMessage('Could not start sign-in. Allow browser storage and try again.');
    } finally {
      login.disabled = false;
    }
  });
  app.hidden = false;
}

async function start() {
  const url = new URL(location.href);
  const callback = url.pathname === '/callback';
  if (callback) loading.textContent = 'Completing sign-in…';

  let manager;
  let user;
  try {
    manager = createUserManager();
    user = await restoreSession(manager, url, history);
    manager.events.addAccessTokenExpired(async () => {
      await manager.removeUser();
      if (location.pathname === '/workspace') location.replace('/');
      else location.reload();
    });
  } catch (error) {
    if (callback) history.replaceState(null, '', '/');
    renderSignInError(message, error, url);
  }

  if (user && location.pathname === '/workspace') {
    showWorkspace(manager, user);
  } else {
    await showPortfolio(manager, user);
  }
  loading.hidden = true;
}

// Recheck the session when Back restores a page from the browser cache.
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
start();

// Vitals reporting is a local-development concern: enabled in `npm run dev`
// (DEV) or when the Docker build passes ENABLE_METRICS=1 (compose). The
// condition is statically false in default production builds, so the dynamic
// import is tree-shaken out of the bundle entirely.
if (import.meta.env.DEV || import.meta.env.VITE_ENABLE_METRICS === '1') {
  import('./lib/vitals-reporter.js').then((m) => m.reportWebVitals());
}
