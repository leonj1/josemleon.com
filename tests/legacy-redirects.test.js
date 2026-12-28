import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localArticles } from '../src/lib/content.js';
import { LegacyRoute, legacyPageIds } from '../src/lib/legacy-route.js';

const redirects = readFileSync(new URL('../nginx/legacy-redirects.conf', import.meta.url), 'utf8');
const defaultTemplate = readFileSync(new URL('../nginx/default.conf.template', import.meta.url), 'utf8');
const metricsTemplate = readFileSync(new URL('../nginx/metrics.conf.template', import.meta.url), 'utf8');
const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
const route = new LegacyRoute(legacyPageIds);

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

test('nginx 301s /Blog and /blog roots to /articles', () => {
  assert.match(redirects, /location ~\* \^\/blog\/\?\$ \{\s*return 301 \/articles\$is_args\$args;/);
  assert.equal(route.pageFor('/Blog'), '/articles');
  assert.equal(route.pageFor('/blog/'), '/articles');
});

test('nginx 301s old blog categories to /articles', () => {
  assert.match(redirects, /location ~\* \^\/blog\/\(technical\|managerial\|personal\|travel\)\/\?\$ \{\s*return 301 \/articles\$is_args\$args;/);
  for (const category of ['technical', 'managerial', 'personal', 'travel']) {
    assert.equal(route.pageFor(`/Blog/${category}`), '/articles');
  }
});

test('nginx 301s hosted article slugs to the lowercase /articles URL', () => {
  for (const article of localArticles()) {
    const pattern = new RegExp(
      String.raw`location ~\* \^\/blog\/${article.slug}\/\?\$ \{\s*return 301 \/articles\/${article.slug}\$is_args\$args;`,
    );
    assert.match(redirects, pattern, article.slug);
    assert.equal(route.pageFor(`/Blog/${article.slug}`), `/articles/${article.slug}`);
  }
});

test('nginx 301s remaining /Blog/<slug> paths to /articles/<slug>', () => {
  assert.match(redirects, /location ~\* \^\/blog\/\(\[\^\/\]\+\)\/\?\$ \{\s*return 301 \/articles\/\$1\$is_args\$args;/);
});
