const HASH_PATHS = Object.freeze({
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

/**
 * @param {string} pathname
 * @returns {string}
 */
export function normalizePath(pathname) {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/**
 * @param {string} hash
 * @returns {string | undefined}
 */
export function pathForHash(hash) {
  const id = hash.replace(/^#/, '');
  return HASH_PATHS[id];
}

/**
 * @param {string} pathname
 * @returns {{ name: string, title: string, section?: string, slug?: string }}
 */
export function matchRoute(pathname) {
  const path = normalizePath(pathname);
  if (path === '/') return { name: 'home', title: 'Jose M. Leon — josemleon.com' };
  if (path === '/projects') return { name: 'projects', title: 'Projects — Jose M. Leon', section: 'projects' };
  if (path === '/projects/api-generator') {
    return { name: 'project', title: 'api-generator — Jose M. Leon', section: 'projects', slug: 'api-generator' };
  }
  if (path === '/articles') return { name: 'articles', title: 'Articles — Jose M. Leon', section: 'articles' };
  if (path.startsWith('/articles/')) {
    const slug = path.slice('/articles/'.length);
    return { name: 'article', title: 'Articles — Jose M. Leon', section: 'articles', slug };
  }
  if (path === '/maker-lab') return { name: 'maker', title: 'Maker Lab — Jose M. Leon', section: 'maker' };
  if (path === '/resume') return { name: 'resume', title: 'Resume — Jose M. Leon', section: 'resume' };
  if (path === '/workspace') return { name: 'workspace', title: 'Workspace — Jose M. Leon' };
  return { name: 'missing', title: 'Page not found — Jose M. Leon' };
}

export { HASH_PATHS };
