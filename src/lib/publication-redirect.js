import { links } from './content.js';

/** Publication that now hosts the site's writing. */
export const PUBLICATION_URL = links.substack;

/**
 * True for retired on-site writing paths that now 301 to Substack.
 * Matching is case-insensitive and ignores a trailing slash.
 *
 * @param {string} pathname
 */
export function isPublicationPath(pathname) {
  const path = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  return path === '/articles'
    || path.startsWith('/articles/')
    || path === '/blog'
    || path.startsWith('/blog/')
    || path === '/writing';
}

/**
 * @param {string} [search]
 */
export function publicationRedirectHref(search = '') {
  return `${PUBLICATION_URL}${search}`;
}
