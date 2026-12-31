import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const nginxBin = findNginx();

function findNginx() {
  for (const candidate of ['nginx', '/usr/sbin/nginx', '/usr/bin/nginx']) {
    const result = spawnSync(candidate, ['-v'], { encoding: 'utf8' });
    if (!result.error) return candidate;
  }
  return null;
}

function renderTemplate(source, vars) {
  return source.replace(/\$\{([A-Z_]+)\}/g, (_, name) => {
    if (!(name in vars)) throw new Error(`missing template variable ${name}`);
    return String(vars[name]);
  });
}

function relativeLocation(location, expected) {
  assert.equal(typeof location, 'string');
  assert.equal(location, expected);
  assert.equal(location.startsWith('/'), true, location);
  assert.equal(/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(location), false, location);
  assert.equal(location.includes('://'), false, location);
}

async function waitForNginx(port) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, { redirect: 'manual' });
      if (response.status) return;
    } catch {
      await delay(50);
    }
  }
  throw new Error(`nginx did not start on port ${port}`);
}

async function withNginx(templateName, vars, run, extraFiles = []) {
  // Avoid probing a different service already listening on the usual dev port.
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));

  const dir = mkdtempSync(join(tmpdir(), 'nginx-redirects-'));
  const html = join(dir, 'html');
  const logs = join(dir, 'logs');
  mkdirSync(html);
  mkdirSync(logs);
  writeFileSync(join(html, 'index.html'), '<!doctype html><title>ok</title>');
  for (const fileName of extraFiles) {
    copyFileSync(join(repoRoot, 'public', fileName), join(html, fileName));
  }

  const rendered = renderTemplate(
    readFileSync(join(repoRoot, 'nginx', templateName), 'utf8'),
    { ...vars, PORT: port },
  )
    .replaceAll('/etc/nginx/oidc.conf', join(repoRoot, 'nginx/oidc.conf'))
    .replaceAll('/etc/nginx/legacy-redirects.conf', join(repoRoot, 'nginx/legacy-redirects.conf'))
    .replace('root /usr/share/nginx/html;', `root ${html};`);

  const serverConf = join(dir, 'server.conf');
  const nginxConf = join(dir, 'nginx.conf');
  writeFileSync(serverConf, rendered);
  writeFileSync(nginxConf, `
worker_processes 1;
pid ${join(dir, 'nginx.pid')};
error_log ${join(logs, 'error.log')};
events { worker_connections 32; }
http {
    access_log off;
    client_body_temp_path ${join(dir, 'client')};
    proxy_temp_path ${join(dir, 'proxy')};
    fastcgi_temp_path ${join(dir, 'fastcgi')};
    uwsgi_temp_path ${join(dir, 'uwsgi')};
    scgi_temp_path ${join(dir, 'scgi')};
    include ${serverConf};
}
`);

  const configTest = spawnSync(nginxBin, ['-t', '-c', nginxConf, '-p', dir], { encoding: 'utf8' });
  assert.equal(configTest.status, 0, configTest.stderr || configTest.stdout);

  const child = spawn(nginxBin, ['-c', nginxConf, '-p', dir, '-g', 'daemon off;'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });

  try {
    await waitForNginx(port);
    await run(port);
  } catch (error) {
    error.message = `${error.message}\nnginx stderr:\n${stderr}`;
    throw error;
  } finally {
    child.kill('SIGQUIT');
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      delay(1000).then(() => child.kill('SIGKILL')),
    ]);
    rmSync(dir, { recursive: true, force: true });
  }
}

async function assertRedirect(port, path, expected) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    redirect: 'manual',
    headers: { Host: 'josemleon.com' },
  });
  assert.equal(response.status, 301, path);
  relativeLocation(response.headers.get('location'), expected);
}

const cases = [
  ['/Blog', '/articles'],
  ['/blog/', '/articles'],
  ['/Blog/travel', '/articles'],
  ['/Blog/git-ten-commandments', '/articles/git-ten-commandments'],
  ['/BLOG/Git-Ten-Commandments', '/articles/git-ten-commandments'],
  ['/blog/let-the-event-pick-the-destination/', '/articles/let-the-event-pick-the-destination'],
  ['/Blog/unknown-legacy-post', '/articles/unknown-legacy-post'],
  ['/Blog/git-ten-commandments?utm=1', '/articles/git-ten-commandments?utm=1'],
];

test('default nginx template 301s legacy /Blog URLs with relative Location headers', {
  skip: nginxBin ? false : 'nginx is not installed',
}, async () => {
  await withNginx('default.conf.template', {}, async (port) => {
    for (const [path, expected] of cases) {
      await assertRedirect(port, path, expected);
    }
  });
});

test('metrics nginx template 301s legacy /Blog URLs with relative Location headers', {
  skip: nginxBin ? false : 'nginx is not installed',
}, async () => {
  await withNginx('metrics.conf.template', {
    INGEST_HOST: '127.0.0.1',
    INGEST_PORT: '9091',
  }, async (port) => {
    for (const [path, expected] of cases) {
      await assertRedirect(port, path, expected);
    }
  });
});

for (const template of ['default.conf.template', 'metrics.conf.template']) {
  test(template + ' preloads the lab image only on the homepage', {
    skip: nginxBin ? false : 'nginx is not installed',
  }, async () => {
    await withNginx(template, { INGEST_HOST: '127.0.0.1', INGEST_PORT: '9091' }, async port => {
      for (const path of ['/', '/?ref=test', '/projects', '/resume', '/callback', '/workspace']) {
        const response = await fetch(`http://127.0.0.1:${port}${path}`);
        assert.equal(response.status, 200, path);
        assert.equal(await response.text(), '<!doctype html><title>ok</title>', path);
        const expected = path === '/' || path === '/?ref=test'
          ? '</builders-lab-dark.jpg>; rel=preload; as=image' : null;
        assert.equal(response.headers.get('link'), expected, path);
      }
    });
  });
}

const iconFiles = [
  ['/favicon.ico', 'image/x-icon', 'favicon.ico'],
  ['/favicon.svg', 'image/svg+xml', 'favicon.svg'],
  ['/apple-touch-icon.png', 'image/png', 'apple-touch-icon.png'],
  ['/icon-192.png', 'image/png', 'icon-192.png'],
  ['/icon-512.png', 'image/png', 'icon-512.png'],
  ['/site.webmanifest', 'application/manifest+json', 'site.webmanifest'],
];

for (const template of ['default.conf.template', 'metrics.conf.template']) {
  test(template + ' 404s missing site icons instead of returning the SPA HTML fallback', {
    skip: nginxBin ? false : 'nginx is not installed',
  }, async () => {
    await withNginx(template, { INGEST_HOST: '127.0.0.1', INGEST_PORT: '9091' }, async port => {
      for (const [urlPath] of iconFiles) {
        const missing = await fetch(`http://127.0.0.1:${port}${urlPath}`);
        assert.equal(missing.status, 404, urlPath);
        assert.equal((await missing.text()).includes('<!doctype html>'), false, urlPath);
      }
    });
  });

  test(template + ' serves site icons as images instead of the SPA HTML fallback', {
    skip: nginxBin ? false : 'nginx is not installed',
  }, async () => {
    const extraFiles = iconFiles.map(([, , fileName]) => fileName);
    await withNginx(template, { INGEST_HOST: '127.0.0.1', INGEST_PORT: '9091' }, async port => {
      for (const [urlPath, contentType, fileName] of iconFiles) {
        const response = await fetch(`http://127.0.0.1:${port}${urlPath}`);
        assert.equal(response.status, 200, urlPath);
        assert.equal(response.headers.get('content-type')?.split(';')[0], contentType, urlPath);
        const body = Buffer.from(await response.arrayBuffer());
        assert.equal(body.equals(readFileSync(join(repoRoot, 'public', fileName))), true, urlPath);
        assert.equal(body.subarray(0, 15).toString('utf8').includes('<!doctype html>'), false, urlPath);
      }
    }, extraFiles);
  });
}
