import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyCanonical, canonicalHref, CANONICAL_ORIGIN } from '../src/lib/canonical.js';
import { apiGenerator } from '../src/lib/content.js';

function sitemapLocs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
}

function publicPaths() {
  return [
    '/',
    '/projects',
    `/projects/${apiGenerator.slug}`,
    '/resume',
  ];
}

function fakeDocument() {
  const links = [];
  const doc = {
    head: {
      appendChild(node) {
        links.push(node);
        return node;
      },
    },
    querySelector(selector) {
      if (selector !== 'link[rel="canonical"]') return null;
      return links.find((node) => node.getAttribute('rel') === 'canonical') ?? null;
    },
    createElement() {
      const attrs = {};
      return {
        setAttribute(name, value) {
          attrs[name] = String(value);
        },
        getAttribute(name) {
          return attrs[name];
        },
        remove() {
          const index = links.indexOf(this);
          if (index >= 0) links.splice(index, 1);
        },
      };
    },
  };
  return { doc, links };
}

test('canonical URLs match the sitemap for every public page', () => {
  const xml = readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8');
  const locs = sitemapLocs(xml);
  assert.deepEqual(locs, publicPaths().map((path) => canonicalHref(path)));
  for (const path of publicPaths()) {
    const href = canonicalHref(path);
    assert.equal(href?.startsWith(`${CANONICAL_ORIGIN}/`), true, path);
    assert.equal(href?.includes('www.'), false, path);
  }
});

test('canonical URLs ignore trailing slashes except on the homepage', () => {
  assert.equal(canonicalHref('/'), `${CANONICAL_ORIGIN}/`);
  assert.equal(canonicalHref('/projects/'), `${CANONICAL_ORIGIN}/projects`);
  assert.equal(canonicalHref('/projects/api-generator/'), `${CANONICAL_ORIGIN}/projects/api-generator`);
  assert.equal(canonicalHref('/resume/'), `${CANONICAL_ORIGIN}/resume`);
});

test('private, auth, redirected, and missing pages have no canonical URL', () => {
  assert.equal(canonicalHref('/workspace'), undefined);
  assert.equal(canonicalHref('/callback'), undefined);
  assert.equal(canonicalHref('/articles'), undefined);
  assert.equal(canonicalHref('/articles/git-ten-commandments'), undefined);
  assert.equal(canonicalHref('/articles/no-such-post'), undefined);
  assert.equal(canonicalHref('/no-such-page'), undefined);
});

test('applyCanonical writes, updates, and removes the link tag', () => {
  const { doc, links } = fakeDocument();
  applyCanonical(doc, '/projects/api-generator');
  assert.equal(links.length, 1);
  assert.equal(links[0].getAttribute('rel'), 'canonical');
  assert.equal(links[0].getAttribute('href'), `${CANONICAL_ORIGIN}/projects/api-generator`);

  applyCanonical(doc, '/resume');
  assert.equal(links.length, 1);
  assert.equal(links[0].getAttribute('href'), `${CANONICAL_ORIGIN}/resume`);

  applyCanonical(doc, '/workspace');
  assert.equal(links.length, 0);
});
