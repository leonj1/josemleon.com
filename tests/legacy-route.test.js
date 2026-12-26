import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LegacyRoute, legacyPageIds } from '../src/lib/legacy-route.js';
import { matchRoute, pathForHash } from '../src/lib/routes.js';
import { articles, featuredWork, isExternalArticle, links, localArticles, resume } from '../src/lib/content.js';
import { FakeHistory } from './fake-history.js';

const route = new LegacyRoute(legacyPageIds);

test('rewrites a legacy blog post path to its article page', () => {
  const history = new FakeHistory();
  route.rewrite({ pathname: '/Blog/git-ten-commandments', hash: '' }, history);
  assert.deepEqual(history.replacements, [{ state: null, unused: '', url: '/articles/git-ten-commandments' }]);
});

test('matches legacy paths case-insensitively and ignores trailing slashes', () => {
  const history = new FakeHistory();
  route.rewrite({ pathname: '/Projects/api-generator/', hash: '' }, history);
  assert.deepEqual(history.replacements, [{ state: null, unused: '', url: '/projects/api-generator' }]);
});

test('maps every legacy index and post to a lab page', () => {
  assert.deepEqual(
    ['/Blog', '/Blog/travel', '/projects', '/Blog/let-the-event-pick-the-destination'].map((p) => route.pageFor(p)),
    ['/articles', '/articles', '/projects', '/articles/let-the-event-pick-the-destination'],
  );
});

test('does not rewrite removed articles to lab pages', () => {
  assert.equal(route.pageFor('/Blog/the-iterative-mindset'), undefined);
  assert.equal(route.pageFor('/Blog/leading-engineering-teams-at-scale'), undefined);
});

test('leaves the root and unknown paths untouched', () => {
  const history = new FakeHistory();
  route.rewrite({ pathname: '/', hash: '' }, history);
  route.rewrite({ pathname: '/Blog/no-such-post', hash: '' }, history);
  assert.deepEqual(history.replacements, []);
});

test('rewrites explorer hashes onto lab paths', () => {
  const history = new FakeHistory();
  route.rewrite({ pathname: '/', hash: '#git' }, history);
  assert.deepEqual(history.replacements, [{ state: null, unused: '', url: '/articles/git-ten-commandments' }]);
  assert.equal(pathForHash('#workshop'), '/projects');
});

test('sends the retired Maker Lab page to the homepage', () => {
  const history = new FakeHistory();
  route.rewrite({ pathname: '/maker-lab', hash: '' }, history);
  route.rewrite({ pathname: '/', hash: '#agents' }, history);
  assert.deepEqual(history.replacements.map((entry) => entry.url), ['/', '/']);
  assert.equal(pathForHash('#agents'), '/');
});

test('every mapped path is a known lab route', () => {
  for (const page of Object.values(legacyPageIds)) {
    assert.notEqual(matchRoute(page).name, 'missing', `missing route ${page}`);
  }
});

test('preserves verified public links and existing writing', () => {
  assert.equal(links.github, 'https://github.com/leonj1');
  assert.equal(links.substack, 'https://substack.com/@leonj1');
  assert.equal(links.x, 'https://x.com/leonj1');
  assert.equal(links.linkedin, 'https://www.linkedin.com/in/josemleon/');
  assert.deepEqual(articles.map((article) => article.slug), [
    'one-personal-id-no-matter-which-identity',
    'why-i-built-my-own-identity-provider',
    'git-ten-commandments',
    'let-the-event-pick-the-destination',
  ]);
  assert.deepEqual(localArticles().map((article) => article.slug), [
    'git-ten-commandments',
    'let-the-event-pick-the-destination',
  ]);
  assert.deepEqual(
    articles.filter((article) => isExternalArticle(article)).map((article) => article.href),
    [
      'https://leonj1.substack.com/p/one-personal-id-no-matter-which-identity',
      'https://leonj1.substack.com/p/why-i-built-my-own-identity-provider',
    ],
  );
  assert.equal(resume.career[0].org, 'Blackstone');
  assert.equal(resume.platform.body, 'Over four years, I scaled our platform from 1,000 to 250,000 requests per 5 minutes while maintaining a 99.9993% SLO.');
  assert.deepEqual(resume.platform.facts, [
    ['Throughput', '250,000 requests per 5 minutes'],
    ['Starting throughput', '1,000 requests per 5 minutes'],
    ['SLO', '99.9993%'],
    ['Period', 'Four years'],
  ]);
});

test('features only public repositories, each linked to its own page', () => {
  assert.deepEqual(featuredWork.map((item) => item.href), [
    `${links.github}/nighthawk`,
    `${links.github}/determined`,
  ]);
});
