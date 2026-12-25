// Maps URLs from the previous React site (e.g. /Blog/git-ten-commandments)
// and the later explorer hashes onto the lab site paths, so old links and
// bookmarks keep landing on the right page.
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
    const key = pathname.toLowerCase().replace(/\/+$/, '');
    return this.pageIds[key];
  }

  /**
   * @param {Pick<Location, 'pathname' | 'hash'>} location
   * @param {Pick<History, 'replaceState'>} history
   */
  rewrite(location, history) {
    const page = this.pageFor(location.pathname);
    if (page !== undefined) {
      history.replaceState(null, '', page);
      return;
    }
    const hashPath = hashToPath(location.hash);
    if (hashPath && normalize(location.pathname) === '/') {
      history.replaceState(null, '', hashPath);
    }
  }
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
  '/blog': '/articles',
  '/blog/technical': '/articles',
  '/blog/managerial': '/articles',
  '/blog/personal': '/articles',
  '/blog/travel': '/articles',
  '/blog/git-ten-commandments': '/articles/git-ten-commandments',
  '/blog/let-the-event-pick-the-destination': '/articles/let-the-event-pick-the-destination',
  '/projects': '/projects',
  '/projects/api-generator': '/projects/api-generator',
  '/writing': '/articles',
  '/maker-lab': '/maker-lab',
  '/resume': '/resume',
});

export const legacyHashIds = Object.freeze({
  home: '/',
  about: '/resume',
  platform: '/resume',
  career: '/resume',
  workshop: '/projects',
  'api-generator': '/projects/api-generator',
  agents: '/maker-lab',
  writing: '/articles',
  git: '/articles/git-ten-commandments',
  travel: '/articles/let-the-event-pick-the-destination',
  contact: '/resume',
  credits: '/',
});
