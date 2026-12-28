import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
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

function publicationLocation(location, expected) {
  assert.equal(typeof location, 'string');
  assert.equal(location, expected);
  assert.equal(location.startsWith('https://leonj1.substack.com'), true, location);
  assert.equal(location.includes(':8080'), false, location);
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

async function withNginx(templateName, vars, run) {
  const dir = mkdtempSync(join(tmpdir(), 'nginx-redirects-'));
  const html = join(dir, 'html');
  const logs = join(dir, 'logs');
  mkdirSync(html);
  mkdirSync(logs);
  writeFileSync(join(html, 'index.html'), '<!doctype html><title>ok</title>');

  const rendered = renderTemplate(
    readFileSync(join(repoRoot, 'nginx', templateName), 'utf8'),
    vars,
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
    await waitForNginx(vars.PORT);
    await run(Number(vars.PORT));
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
  publicationLocation(response.headers.get('location'), expected);
}

const publication = 'https://leonj1.substack.com';
const cases = [
  ['/articles', publication],
  ['/articles/', publication],
  ['/Articles/git-ten-commandments', publication],
  ['/articles/let-the-event-pick-the-destination/', publication],
  ['/Blog', publication],
  ['/blog/', publication],
  ['/Blog/travel', publication],
  ['/Blog/git-ten-commandments', publication],
  ['/BLOG/Git-Ten-Commandments', publication],
  ['/blog/let-the-event-pick-the-destination/', publication],
  ['/Blog/unknown-legacy-post', publication],
  ['/Blog/git-ten-commandments?utm=1', `${publication}?utm=1`],
  ['/articles/git-ten-commandments?utm=1', `${publication}?utm=1`],
];

test('default nginx template 301s retired writing URLs to the Substack publication', {
  skip: nginxBin ? false : 'nginx is not installed',
}, async () => {
  await withNginx('default.conf.template', { PORT: '8080' }, async (port) => {
    for (const [path, expected] of cases) {
      await assertRedirect(port, path, expected);
    }
  });
});

test('metrics nginx template 301s retired writing URLs to the Substack publication', {
  skip: nginxBin ? false : 'nginx is not installed',
}, async () => {
  await withNginx('metrics.conf.template', {
    PORT: '8080',
    INGEST_HOST: '127.0.0.1',
    INGEST_PORT: '9091',
  }, async (port) => {
    for (const [path, expected] of cases) {
      await assertRedirect(port, path, expected);
    }
  });
});
