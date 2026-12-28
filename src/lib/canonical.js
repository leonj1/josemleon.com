import { articleBySlug } from './content.js';
import { matchRoute, normalizePath } from './routes.js';

/** Apex origin used by the sitemap and every public canonical URL. */
export const CANONICAL_ORIGIN = 'https://josemleon.com';

/**
 * Canonical URL for a public route, matching `public/sitemap.xml`.
 * Private, auth, and missing pages have no canonical.
 *
 * @param {string} pathname
 * @returns {string | undefined}
 */
export function canonicalHref(pathname) {
  const path = normalizePath(pathname);
  const route = matchRoute(path);
  if (route.name === 'missing' || route.name === 'workspace') return undefined;
  if (route.name === 'article' && !articleBySlug(route.slug || '')) return undefined;
  if (path === '/') return `${CANONICAL_ORIGIN}/`;
  return `${CANONICAL_ORIGIN}${path}`;
}

/**
 * Create, update, or remove `<link rel="canonical">` for the current route.
 *
 * @param {Document} doc
 * @param {string} pathname
 */
export function applyCanonical(doc, pathname) {
  const href = canonicalHref(pathname);
  const existing = doc.querySelector('link[rel="canonical"]');
  if (!href) {
    existing?.remove();
    return;
  }
  const link = existing ?? doc.head.appendChild(doc.createElement('link'));
  link.setAttribute('rel', 'canonical');
  link.setAttribute('href', href);
}
