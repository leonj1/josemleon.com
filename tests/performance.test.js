import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../scripts/performance-report.js';
import { reportRoute, reportWebVitals } from '../src/lib/vitals-reporter.js';

test('ranks routes by median LCP and keeps the corresponding waterfall', () => {
  const samples = [120, 80, 100, 200, 140, 220, 60].map((LCP, i) => ({
    path: '/', LCP, LOAD: 50 + i, TTFB: 2, FCP: 34, resources: [i],
  }));
  const pages = summarize([{ ...samples[0], path: '/resume', LCP: 90 }, ...samples]);
  assert.deepEqual(pages.map(p => p.path), ['/', '/resume']);
  assert.equal(pages[0].lcp, 120);
  assert.equal(pages[0].load, 53);
  assert.equal(pages[0].p75, 200);
  assert.deepEqual(pages[0].resources, [0]);
});

test('private, missing and unknown article paths never start document observers', () => {
  for (const path of ['/callback', '/workspace', '/unknown', '/articles/missing']) {
    // There is deliberately no document or window in this test.
    reportWebVitals(path);
  }
});

function setupRouteTiming(t) {
  const frames = [];
  const beacons = [];
  const globals = {
    location: { pathname: '/projects' },
    document: Object.assign(new EventTarget(), { hidden: false }),
    requestAnimationFrame: callback => frames.push(callback),
    navigator: { sendBeacon(url, body) { beacons.push([url, JSON.parse(body)]); return true; } },
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  return { frames, beacons };
}

test('route timings discard a tab switch between frames and resume on the next navigation', (t) => {
  const { frames, beacons } = setupRouteTiming(t);
  reportRoute();
  frames.shift()();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  frames.shift()();
  assert.equal(beacons.length, 0);

  location.pathname = '/articles';
  reportRoute();
  while (frames.length) frames.shift()();
  assert.deepEqual(beacons.map(([, metric]) => metric.path), ['/articles']);
});

test('route timings ignore hidden, superseded and private views and normalize paths', (t) => {
  const { frames, beacons } = setupRouteTiming(t);
  reportRoute();
  location.pathname = '/callback';
  reportRoute();
  while (frames.length) frames.shift()();
  document.hidden = true;
  location.pathname = '/articles';
  reportRoute();
  document.hidden = false;
  location.pathname = '/resume/';
  reportRoute();
  frames.shift()();
  assert.equal(beacons.length, 0);
  frames.shift()();
  assert.equal(beacons.length, 1);
  const [[url, { value, ...labels }]] = beacons;
  assert.equal(url, '/metrics');
  assert.ok(value >= 0);
  assert.deepEqual(labels, { path: '/resume', name: 'ROUTE', rating: 'unrated', navType: 'spa' });
});
