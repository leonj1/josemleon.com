import { readFile, writeFile } from 'node:fs/promises';

export function summarize(samples) {
  const pages = [];
  for (const path of new Set(samples.map(s => s.path))) {
    const visits = samples.filter(s => s.path === path);
    // Use nearest ranks. Preserve an actual median-LCP visit for the waterfall.
    function at(metric, quantile = 0.5) {
      const sorted = [...visits].sort((a, b) => a[metric] - b[metric]);
      return sorted[Math.ceil(quantile * sorted.length) - 1];
    }
    const visit = at('LCP');
    pages.push({
      path, load: at('LOAD').LOAD, ttfb: at('TTFB').TTFB, fcp: at('FCP').FCP,
      lcp: visit.LCP, p75: at('LCP', 0.75).LCP,
      paint: visit.paint, resources: visit.resources,
    });
  }
  return pages.sort((a, b) => b.lcp - a.lcp);
}

export async function writeReport(data, output) {
  const profiles = data.profiles.map(({ name, samples }) => ({ name, pages: summarize(samples) }));
  const template = await readFile(new URL('./performance.html', import.meta.url), 'utf8');
  const json = JSON.stringify({ ...data, profiles }).replaceAll('<', '\\u003c');
  await writeFile(output + '/index.html', template.replace('/*DATA*/', () => json));
}
