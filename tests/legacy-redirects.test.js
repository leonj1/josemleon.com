import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { links } from '../src/lib/content.js';
import { LegacyRoute, legacyPageIds } from '../src/lib/legacy-route.js';

const redirects = readFileSync(new URL('../nginx/legacy-redirects.conf', import.meta.url), 'utf8');
const defaultTemplate = readFileSync(new URL('../nginx/default.conf.template', import.meta.url), 'utf8');
const metricsTemplate = readFileSync(new URL('../nginx/metrics.conf.template', import.meta.url), 'utf8');
const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
const route = new LegacyRoute(legacyPageIds);
const publication = links.substack;

test('both nginx templates include the legacy blog redirects', () => {
  assert.match(defaultTemplate, /include \/etc\/nginx\/legacy-redirects\.conf;/);
  assert.match(metricsTemplate, /include \/etc\/nginx\/legacy-redirects\.conf;/);
  assert.match(dockerfile, /COPY nginx\/legacy-redirects\.conf \/etc\/nginx\/legacy-redirects\.conf/);
});

test('both nginx templates emit relative redirects behind the TLS proxy', () => {
  for (const template of [defaultTemplate, metricsTemplate]) {
    assert.match(template, /listen \$\{PORT\};/);
    assert.match(template, /absolute_redirect off;/);
  }
});

test('nginx 301s /articles and /articles/* to the Substack publication', () => {
  assert.match(redirects, /location ~\* \^\/\(articles\|blog\)\(\/\.\*\)\?\$ \{\s*return 301 https:\/\/leonj1\.substack\.com\$is_args\$args;/);
  assert.equal(route.pageFor('/articles'), publication);
  assert.equal(route.pageFor('/Articles/'), publication);
  assert.equal(route.pageFor('/articles/git-ten-commandments'), publication);
});

test('nginx 301s /Blog, /blog, and nested writing paths to the Substack publication', () => {
  assert.equal(route.pageFor('/Blog'), publication);
  assert.equal(route.pageFor('/blog/'), publication);
  for (const category of ['technical', 'managerial', 'personal', 'travel']) {
    assert.equal(route.pageFor(`/Blog/${category}`), publication);
  }
  assert.equal(route.pageFor('/Blog/git-ten-commandments'), publication);
  assert.equal(route.pageFor('/blog/unknown-legacy-post'), publication);
});

test('nginx 301s the retired /writing alias to the Substack publication', () => {
  assert.match(redirects, /location ~\* \^\/writing\/\?\$ \{\s*return 301 https:\/\/leonj1\.substack\.com\$is_args\$args;/);
  assert.equal(route.pageFor('/writing'), publication);
});
