import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublicationPath, publicationRedirectHref, PUBLICATION_URL } from '../src/lib/publication-redirect.js';
import { links, zones } from '../src/lib/content.js';

test('publication URL is the Substack site, not the profile handle', () => {
  assert.equal(PUBLICATION_URL, 'https://leonj1.substack.com');
  assert.equal(links.substack, PUBLICATION_URL);
  assert.equal(zones.find((zone) => zone.id === 'articles')?.href, PUBLICATION_URL);
});

test('retired writing paths redirect to the publication', () => {
  for (const path of [
    '/articles',
    '/articles/',
    '/Articles/git-ten-commandments',
    '/blog',
    '/Blog/',
    '/blog/travel',
    '/BLOG/Git-Ten-Commandments',
    '/writing',
  ]) {
    assert.equal(isPublicationPath(path), true, path);
  }
  for (const path of ['/', '/projects', '/resume', '/articlesomething', '/blogfoo']) {
    assert.equal(isPublicationPath(path), false, path);
  }
});

test('publication redirects keep the original query string', () => {
  assert.equal(publicationRedirectHref('?utm=1'), 'https://leonj1.substack.com?utm=1');
  assert.equal(publicationRedirectHref(''), 'https://leonj1.substack.com');
});
