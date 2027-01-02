import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const defaultTemplate = readFileSync(new URL('../nginx/default.conf.template', import.meta.url), 'utf8');
const metricsTemplate = readFileSync(new URL('../nginx/metrics.conf.template', import.meta.url), 'utf8');

function pngSize(path) {
  const data = readFileSync(new URL(path, import.meta.url));
  assert.equal(data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), true, path);
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

function icoSizes(path) {
  const data = readFileSync(new URL(path, import.meta.url));
  assert.equal(data.readUInt16LE(0), 0);
  assert.equal(data.readUInt16LE(2), 1);
  const count = data.readUInt16LE(4);
  const sizes = [];
  for (let i = 0; i < count; i += 1) {
    const width = data[6 + 16 * i] || 256;
    const height = data[7 + 16 * i] || 256;
    sizes.push([width, height]);
  }
  return sizes;
}

test('index.html links crawlable icon files and WebSite JSON-LD', () => {
  assert.equal(indexHtml.includes('data:image/svg+xml'), false);
  assert.match(indexHtml, /<link rel="icon" href="\/favicon\.ico"/);
  assert.match(indexHtml, /<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml">/);
  assert.match(indexHtml, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png"/);
  assert.match(indexHtml, /<link rel="manifest" href="\/site\.webmanifest">/);
  assert.match(indexHtml, /<script type="application\/ld\+json">/);
  const jsonLd = indexHtml.match(/<script type="application\/ld\+json">\s*(\{[\s\S]*\})\s*<\/script>/);
  assert.ok(jsonLd);
  const data = JSON.parse(jsonLd[1]);
  const website = data['@graph'].find((node) => node['@type'] === 'WebSite');
  assert.equal(website.name, 'Jose M. Leon');
  assert.equal(website.url, 'https://josemleon.com/');
});

test('favicon files exist as real images with a 48px or larger ICO frame', () => {
  const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
  assert.match(svg, /<svg[\s\S]*viewBox="0 0 32 32"/);
  assert.match(svg, /fill="#080a0e"/);
  assert.match(svg, /fill="#F59E0B"/);

  const sizes = icoSizes('../public/favicon.ico');
  assert.equal(sizes.some(([width, height]) => width >= 48 && width === height), true, String(sizes));
  assert.deepEqual(pngSize('../public/apple-touch-icon.png'), { width: 180, height: 180 });
  assert.deepEqual(pngSize('../public/icon-192.png'), { width: 192, height: 192 });
  assert.deepEqual(pngSize('../public/icon-512.png'), { width: 512, height: 512 });

  const manifest = JSON.parse(readFileSync(new URL('../public/site.webmanifest', import.meta.url), 'utf8'));
  assert.equal(manifest.name, 'Jose M. Leon');
  assert.deepEqual(manifest.icons.map((icon) => icon.src), ['/icon-192.png', '/icon-512.png']);
});

test('nginx templates serve icon files with image types instead of the SPA fallback', () => {
  for (const template of [defaultTemplate, metricsTemplate]) {
    assert.match(template, /location = \/favicon\.ico \{\s*default_type image\/x-icon;\s*try_files \/favicon\.ico =404;/);
    assert.match(template, /location = \/favicon\.svg \{\s*default_type image\/svg\+xml;\s*try_files \/favicon\.svg =404;/);
    assert.match(template, /location = \/apple-touch-icon\.png \{\s*default_type image\/png;\s*try_files \/apple-touch-icon\.png =404;/);
    assert.match(template, /location = \/icon-192\.png \{\s*default_type image\/png;\s*try_files \/icon-192\.png =404;/);
    assert.match(template, /location = \/icon-512\.png \{\s*default_type image\/png;\s*try_files \/icon-512\.png =404;/);
    assert.match(template, /location = \/site\.webmanifest \{\s*default_type application\/manifest\+json;\s*try_files \/site\.webmanifest =404;/);
  }
});
