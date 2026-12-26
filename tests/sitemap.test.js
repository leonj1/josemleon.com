import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apiGenerator, localArticles } from '../src/lib/content.js';

const SITE = 'https://josemleon.com';

function publicPageUrls() {
  return [
    `${SITE}/`,
    `${SITE}/projects`,
    `${SITE}/projects/${apiGenerator.slug}`,
    `${SITE}/articles`,
    ...localArticles().map((article) => `${SITE}/articles/${article.slug}`),
    `${SITE}/resume`,
  ];
}

function sitemapLocs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
}

test('sitemap.xml lists every current public page with canonical apex URLs', () => {
  const xml = readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.deepEqual(sitemapLocs(xml), publicPageUrls());
  for (const loc of sitemapLocs(xml)) {
    assert.equal(loc.startsWith(`${SITE}/`), true, loc);
    assert.equal(loc.includes('www.'), false, loc);
  }
  assert.equal(xml.includes('/workspace'), false);
  assert.equal(xml.includes('/callback'), false);
  assert.equal(xml.includes('/oidc/'), false);
});

test('robots.txt points crawlers at the canonical sitemap', () => {
  const robots = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
  assert.match(robots, /^Sitemap: https:\/\/josemleon\.com\/sitemap\.xml$/m);
});
