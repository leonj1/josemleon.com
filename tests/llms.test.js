import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apiGenerator } from '../src/lib/content.js';
import {
  llmsElsewhere,
  llmsProjects,
  llmsSummary,
  llmsWriting,
  llmsWritingFeed,
  renderLlmsTxt,
} from '../src/lib/llms.js';

const published = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8');
const rendered = renderLlmsTxt();

const expectedWriting = [
  'https://leonj1.substack.com/p/why-i-built-my-own-identity-provider',
  'https://leonj1.substack.com/p/one-personal-id-no-matter-which-identity',
  'https://leonj1.substack.com/p/i-got-tired-of-ai-coding-tools-writing',
  'https://leonj1.substack.com/p/why-i-let-ai-coding-agents-work-without',
  'https://leonj1.substack.com/p/what-determined-taught-me-about-goals',
  'https://leonj1.substack.com/p/my-home-setup-reusing-the-hardware',
  'https://leonj1.substack.com/p/git-ten-commandments',
  'https://leonj1.substack.com/p/let-the-event-pick-the-destination',
];

const allowedGithubUrls = Object.freeze([
  'https://github.com/leonj1',
  'https://github.com/leonj1/determined',
  'https://github.com/leonj1/nighthawk',
]);

const retiredOnSiteArticleUrls = [
  'josemleon.com/articles/git-ten-commandments',
  'josemleon.com/articles/let-the-event-pick-the-destination',
];

function githubUrls(text) {
  return [...text.matchAll(/https?:\/\/(?:www\.)?github\.com\/[^\s)>\]]+/gi)]
    .map((match) => match[0].replace(/[.,;:]+$/, ''));
}

test('public/llms.txt matches the generated personal index', () => {
  assert.equal(published, rendered);
  assert.match(published, /^# Jose M\. Leon\n/);
  assert.match(published, new RegExp(`^> ${llmsSummary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
});

test('llms.txt lists every published Substack post with a Substack URL', () => {
  assert.equal(llmsWriting.length, 8);
  assert.deepEqual(
    [...llmsWriting.map((item) => item.href)].sort(),
    [...expectedWriting].sort(),
  );
  for (const href of expectedWriting) {
    assert.equal(published.includes(`](${href})`), true, href);
  }
  assert.equal(published.includes(llmsWritingFeed), true);
  assert.equal(published.includes('https://josemleon.com/articles/'), false);
});

test('llms.txt lists public projects and keeps api-generator while the site still serves it', () => {
  assert.deepEqual(llmsProjects.map((item) => item.title), [
    'determined',
    'nighthawk',
    'LinkTote',
    'InboxTidy',
    'api-generator',
  ]);
  assert.equal(published.includes('https://github.com/leonj1/determined'), true);
  assert.equal(published.includes('https://determined.sh'), true);
  assert.equal(published.includes('https://github.com/leonj1/nighthawk'), true);
  assert.equal(published.includes('https://linktote.com'), true);
  assert.equal(published.includes('https://inboxtidy.com'), true);
  assert.equal(apiGenerator.slug, 'api-generator');
  assert.equal(published.includes('https://josemleon.com/projects/api-generator'), true);
});

test('llms.txt keeps Site and Elsewhere, including Medium and the Substack publication', () => {
  assert.equal(published.includes('## Site'), true);
  assert.equal(published.includes('https://josemleon.com/'), true);
  assert.equal(published.includes('https://josemleon.com/projects'), true);
  assert.equal(published.includes('https://josemleon.com/resume'), true);
  assert.equal(published.includes('## Elsewhere'), true);
  assert.equal(llmsElsewhere.some((item) => item.href === 'https://medium.com/@leonj1'), true);
  assert.equal(llmsElsewhere.some((item) => item.href === 'https://leonj1.substack.com'), true);
  assert.equal(published.includes('https://medium.com/@leonj1'), true);
  assert.equal(published.includes('https://leonj1.substack.com'), true);
});

test('llms.txt only links approved public GitHub URLs', () => {
  const found = githubUrls(published);
  assert.equal(found.length > 0, true);
  for (const href of found) {
    assert.equal(allowedGithubUrls.includes(href), true, href);
  }
  for (const href of allowedGithubUrls) {
    assert.equal(published.includes(href), true, href);
  }
});

test('llms.txt points Git and travel writing at Substack rather than on-site copies', () => {
  for (const needle of retiredOnSiteArticleUrls) {
    assert.equal(published.includes(needle), false, needle);
  }
});
