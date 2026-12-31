import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const nginxBin = findNginx();
const llmsBody = readFileSync(join(repoRoot, 'public/llms.txt'), 'utf8');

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

async function withNginx(templateName, vars, files, run) {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));

  const dir = mkdtempSync(join(tmpdir(), 'nginx-llms-'));
  const html = join(dir, 'html');
  const logs = join(dir, 'logs');
  mkdirSync(html);
  mkdirSync(logs);
  writeFileSync(join(html, 'index.html'), '<!doctype html><title>ok</title>');
  for (const [name, contents] of Object.entries(files)) {
    writeFileSync(join(html, name), contents);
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

for (const template of ['default.conf.template', 'metrics.conf.template']) {
  test(`${template} serves llms.txt as text/plain`, {
    skip: nginxBin ? false : 'nginx is not installed',
  }, async () => {
    await withNginx(template, { INGEST_HOST: '127.0.0.1', INGEST_PORT: '9091' }, {
      'llms.txt': llmsBody,
    }, async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/llms.txt`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') || '', /^text\/plain\b/);
      const body = await response.text();
      assert.equal(body, llmsBody);
      assert.equal(body.includes('<!doctype html'), false);
      assert.equal(body.startsWith('# Jose M. Leon'), true);
    });
  });

  test(`${template} does not fall back to SPA HTML when llms.txt is missing`, {
    skip: nginxBin ? false : 'nginx is not installed',
  }, async () => {
    await withNginx(template, { INGEST_HOST: '127.0.0.1', INGEST_PORT: '9091' }, {}, async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/llms.txt`);
      assert.equal(response.status, 404);
      const body = await response.text();
      assert.equal(body.includes('<!doctype html'), false);
    });
  });
}
