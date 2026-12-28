// Maps URLs from the previous React site (e.g. /Blog/git-ten-commandments)
// and the later explorer hashes onto the lab site paths, so old links and
// bookmarks keep landing on the right page. Retired writing URLs go to the
// Substack publication.
import { isPublicationPath, PUBLICATION_URL } from './publication-redirect.js';

export class LegacyRoute {
  /** @param {Readonly<Record<string, string>>} pageIds legacy path → site path */
  constructor(pageIds) {
    this.pageIds = pageIds;
  }

  /**
   * @param {string} pathname
   * @returns {string | undefined}
   */
  pageFor(pathname) {
    if (isPublicationPath(pathname)) return PUBLICATION_URL;
    const key = pathname.toLowerCase().replace(/\/+$/, '');
    return this.pageIds[key];
  }

  /**
   * @param {Pick<Location, 'pathname' | 'hash'> & { search?: string, replace?: (url: string) => void }} location
   * @param {Pick<History, 'replaceState'>} history
   */
  rewrite(location, history) {
    const page = this.pageFor(location.pathname);
    if (page !== undefined) {
      go(page, location, history);
      return;
    }
    const hashPath = hashToPath(location.hash);
    if (hashPath && normalize(location.pathname) === '/') {
      go(hashPath, location, history);
    }
  }
}

/**
 * @param {string} page
 * @param {{ search?: string, replace?: (url: string) => void }} location
 * @param {Pick<History, 'replaceState'>} history
 */
function go(page, location, history) {
  if (/^https?:\/\//.test(page)) {
    const href = `${page}${location.search || ''}`;
    if (typeof location.replace === 'function') {
      location.replace(href);
      return;
    }
    history.replaceState(null, '', href);
    return;
  }
  history.replaceState(null, '', page);
}

/**
 * @param {string} hash
 * @returns {string | undefined}
 */
function hashToPath(hash) {
  const id = hash.replace(/^#/, '');
  return legacyHashIds[id];
}

/**
 * @param {string} pathname
 */
function normalize(pathname) {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export const legacyPageIds = Object.freeze({
  '/home': '/',
  '/projects': '/projects',
  '/projects/api-generator': '/projects/api-generator',
  '/maker-lab': '/',
  '/resume': '/resume',
});

export const legacyHashIds = Object.freeze({
  home: '/',
  about: '/resume',
  platform: '/resume',
  career: '/resume',
  workshop: '/projects',
  'api-generator': '/projects/api-generator',
  agents: '/',
  writing: PUBLICATION_URL,
  git: PUBLICATION_URL,
  travel: PUBLICATION_URL,
  contact: '/resume',
  credits: '/',
});
