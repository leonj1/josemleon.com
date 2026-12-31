import { onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';
import { canonicalHref } from './canonical.js';
import { normalizePath } from './routes.js';

const METRICS_ENDPOINT = '/metrics';
const ALLOWED_NAV_TYPES = ['navigate', 'reload', 'back-forward', 'prerender'];

function sendMetric(path, { name, value, rating, navigationType }) {
  const dashed = String(navigationType).replace(/_/g, '-');
  const navType = dashed === 'back-forward-cache' ? 'back-forward' : dashed;
  if (name !== 'ROUTE' && !ALLOWED_NAV_TYPES.includes(navType)) return;
  const body = JSON.stringify({ name, value, rating, path, navType });
  if (!navigator.sendBeacon?.(METRICS_ENDPOINT, body)) {
    fetch(METRICS_ENDPOINT, { method: 'POST', body, keepalive: true }).catch(() => {});
  }
}

export function reportWebVitals(entryPath) {
  if (!canonicalHref(entryPath)) return;
  // Web Vitals can finalize on the first click or when the document is hidden.
  const report = (metric) => sendMetric(normalizePath(entryPath), metric);
  onLCP(report);
  onINP(report);
  onCLS(report);
  onTTFB(report);
  onFCP(report);

  // loadEventEnd is still zero inside the load listener itself.
  function afterLoad() {
    setTimeout(() => {
      const [nav] = performance.getEntriesByType('navigation');
      if (nav?.loadEventEnd > 0) {
        report({ name: 'LOAD', value: nav.loadEventEnd, rating: 'unrated', navigationType: nav.type });
      }
    }, 0);
  }
  if (document.readyState === 'complete') afterLoad();
  else window.addEventListener('load', afterLoad, { once: true });
}

let latestRoute = 0;

// The router calls this immediately before replacing the DOM. Two animation
// frames allow a paint in between, even when there is no new document load.
export function reportRoute() {
  const id = ++latestRoute;
  const path = normalizePath(location.pathname);
  if (!canonicalHref(path) || document.hidden) return;
  const start = performance.now();
  // Frames can pause while hidden and resume only after the tab is visible again.
  let interrupted = false;
  const onVisibilityChange = () => { interrupted = true; };
  document.addEventListener('visibilitychange', onVisibilityChange, { once: true });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (interrupted || id !== latestRoute || document.hidden || normalizePath(location.pathname) !== path) return;
    sendMetric(path, {
      name: 'ROUTE', value: performance.now() - start, rating: 'unrated', navigationType: 'spa',
    });
  }));
}
