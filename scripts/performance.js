import assert from 'node:assert/strict';
import { copyFile, readFile, stat, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import { IngestRoute } from '../metrics-ingest/dist/routes/IngestRoute.js';
import { MetricsService } from '../metrics-ingest/dist/services/MetricsService.js';
import { canonicalHref } from '../src/lib/canonical.js';
import { summarize, writeReport } from './performance-report.js';

const output = 'performance.local';
const runs = 7;
const viewport = { width: 1365, height: 768 };
const profiles = [
  { name: 'Local', latency: 0 },
  { name: '5 Mbps · 80 ms', latency: 80, download: 625000 },
];

const hero = '/builders-lab-dark.jpg';
const compareHero = process.argv.includes('--compare-hero');
// Visits are serial and each gets a fresh browser context.
let variant = { original: false, preload: true };

async function serve() {
  const config = { build: { outDir: output + '/site' } };
  await build({ ...config, define: { 'import.meta.env.VITE_ENABLE_METRICS': '"1"' } });

  if (compareHero) {
    await copyFile('scripts/hero/original.jpg', output + '/site/original.jpg');
  }

  // Use the real HTTP handler and serializer with a run-local store so lab
  // traffic never enters the visitor database.
  const lines = [];
  const ingest = new IngestRoute(new MetricsService({
    async write(batch) {
      lines.push(...batch);
      return { ok: true };
    },
  })).listener();
  const server = await preview({
    ...config,
    configFile: false,
    preview: { host: '127.0.0.1', port: 0, open: false },
    plugins: [{
      name: 'local-metrics',
      configurePreviewServer({ middlewares }) {
        middlewares.use((req, res, next) => {
          if (req.url === '/metrics') return ingest(req, res);
          // Mirror the exact-root Link header from both production templates.
          if (req.url === '/' && variant.preload) {
            res.setHeader('Link', `<${hero}>; rel=preload; as=image`);
          }
          if (req.url === hero && variant.original) req.url = '/original.jpg';
          next();
        });
      },
    }],
  });
  return { server, lines };
}

async function measure(browser, origin, path, profile) {
  const page = await browser.newPage({ viewport });
  try {
    if (profile.latency) {
      const session = await page.context().newCDPSession(page);
      await session.send('Network.enable');
      await session.send('Network.emulateNetworkConditions', {
        offline: false, latency: profile.latency,
        downloadThroughput: profile.download, uploadThroughput: -1,
      });
    }
    // Attribution remains in the local report. No element content, URLs or
    // resource names are added to the visitor beacon schema.
    await page.addInitScript(() => {
      new PerformanceObserver(list => {
        const entry = list.getEntries().at(-1);
        window.lastPaint = {
          element: entry.element?.localName,
          image: entry.url ? new URL(entry.url).pathname : null,
          time: entry.startTime,
        };
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    });

    const metrics = {};
    const destination = path === '/' ? '/projects' : '/';
    const required = ['LOAD', 'TTFB', 'FCP', 'LCP', 'ROUTE'];
    const received = Promise.all(required.map(async name => {
      const response = await page.waitForResponse(res =>
        res.url() === origin + '/metrics' && res.request().postDataJSON().name === name,
      { timeout: 10000 });
      const beacon = response.request().postDataJSON();
      assert.equal(response.status(), 204);
      assert.equal(beacon.path, name === 'ROUTE' ? destination : path);
      metrics[name] = beacon.value;
    }));
    // Start listening before navigation so early beacons are included.
    const [detail] = await Promise.all([visit(page, origin, path, destination), received]);
    assert.equal(detail.paint.time, metrics.LCP);
    const requests = detail.resources.filter(r => r.path === hero);
    assert.equal(requests.length, path === '/' ? 1 : 0, 'unexpected hero requests on ' + path);
    if (path === '/') assert.equal(detail.paint.image, hero);
    return { path, ...metrics, destination, ...detail };
  } finally {
    await page.close();
  }
}

async function visit(page, origin, path, destination) {
  const response = await page.goto(origin + path);
  assert.equal(response.status(), 200);
  await page.waitForSelector('#app #main');
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), canonicalHref(path));
  const detail = await page.evaluate(async () => {
    await Promise.all([...document.images].map(image => image.decode()));
    await document.fonts.ready;
    // Give the browser time to deliver buffered paint entries after decode.
    await new Promise(resolve => setTimeout(resolve, 250));
    const resources = performance.getEntriesByType('resource')
      .filter(entry => new URL(entry.name).pathname !== '/metrics')
      .map(entry => ({
        path: new URL(entry.name).pathname, start: entry.startTime,
        end: entry.responseEnd, bytes: entry.encodedBodySize,
      }));
    return { paint: window.lastPaint, resources };
  });
  // A real click finalizes LCP and checks that late beacons retain the entry path.
  await page.locator(`#app header a[href="${destination}"]`).click();
  return detail;
}

async function compareHomepage(browser, origin) {
  const profile = profiles[1];
  const variants = [
    { name: 'Original', original: true, preload: false },
    { name: 'Blood JPEG', original: false, preload: false },
    { name: 'Original + preload', original: true, preload: true },
    { name: 'Blood JPEG + preload', original: false, preload: true },
  ];
  const originalBytes = (await stat('scripts/hero/original.jpg')).size;
  const optimizedBytes = (await stat(output + '/site' + hero)).size;
  assert.ok(optimizedBytes < originalBytes);
  const samples = [];
  for (let round = 0; round < runs; round++) {
    for (let i = 0; i < variants.length; i++) {
      variant = variants[(i + round) % variants.length];
      const sample = await measure(browser, origin, '/', profile);
      const request = sample.resources.find(r => r.path === hero);
      assert.equal(request.bytes, variant.original ? originalBytes : optimizedBytes);
      samples.push({ ...variant, ...sample });
    }
  }
  const data = { date: new Date().toISOString(), chromium: browser.version(), viewport, runs, profile, samples };
  await writeFile(output + '/hero.json', JSON.stringify(data, null, 2));
  console.table(variants.map(({ name }) => {
    const [page] = summarize(samples.filter(s => s.name === name));
    const { bytes } = page.resources.find(r => r.path === hero);
    return { name, bytes, fcp: page.fcp, load: Math.round(page.load), lcp: page.lcp, p75: page.p75 };
  }));
}

async function crawl(browser, origin, lines) {
  const xml = await readFile(output + '/site/sitemap.xml', 'utf8');
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, href]) => {
    const path = new URL(href).pathname;
    assert.equal(canonicalHref(path), href);
    return path;
  });
  assert.ok(paths.length > 0);
  const data = { date: new Date().toISOString(), chromium: browser.version(), viewport, runs, profiles };
  for (const profile of profiles) {
    profile.samples = [];
    for (let round = 0; round < runs; round++) {
      // Rotate the first page so startup effects don't always land on home.
      for (let index = 0; index < paths.length; index++) {
        const path = paths[(index + round) % paths.length];
        profile.samples.push(await measure(browser, origin, path, profile));
      }
      console.log(`${profile.name} · round ${round + 1}/${runs}`);
    }
  }
  await writeFile(output + '/samples.json', JSON.stringify(data, null, 2));
  await writeFile(output + '/metrics.prom', lines.join('\n') + '\n');
  await writeReport(data, output);
  console.log(`${lines.length} measurements stored. Open ${output}/index.html`);
}

const { server, lines } = await serve();
try {
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  const browser = await chromium.launch();
  try {
    if (compareHero) await compareHomepage(browser, origin);
    else await crawl(browser, origin, lines);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
