# Page performance plan

1. Measure the seven public sitemap destinations. Use the browser's navigation
   clock for load event completion, time to first byte (TTFB), first contentful
   paint (FCP) and largest contentful paint (LCP). Bind document metrics to
   the entry path, even if the visitor follows a link before reporting.
   Time client-side route changes separately through the first render opportunity.
2. Reuse the opt-in same-origin Web Vitals pipeline. Extend metrics-ingest and
   its VictoriaMetrics series for load and route times. Use VMUI for ongoing
   measurements. Keep synthetic runs separate from visitor history.
3. Build the instrumented site locally, run Playwright Chromium against each
   sitemap path with fresh browser caches, and repeat with a constrained
   connection. Compare medians and p75s, identify the largest painted element
   and inspect its request alongside shared scripts and styles.
4. Generate a portable interactive report and retain raw local measurements.
   Use the slowest page's request timing to pick one change, rerun under the
   same conditions, then check visitor trends before drawing conclusions.

## Reproduce the crawl

Use Node 22 or newer, with the open-source Playwright Chromium browser:

```sh
npm ci
npm --prefix metrics-ingest ci
npx playwright install chromium --only-shell
npm run perf
```

Open `performance.local/index.html` directly in a browser. Select a connection,
then a page to inspect the request waterfall. Each run replaces the local
report, `samples.json` (individual visits) and `metrics.prom` (accepted series).
These artifacts are ignored by Git and excluded from the deployed site.

The command runs a temporary Vite production preview on loopback. It validates
every sitemap entry against the canonical page and uses a fresh browser context
for each visit. Chromium runs at 1365 × 768 with native CPU speed and either
local networking or 5 Mbps download with 80 ms added latency. The first page
rotates each round. The local HTTP handler uses the same validator and series
formatter as Compose, with a temporary store in place of VictoriaMetrics.

Each visit waits for the app, fonts and image decoding, allows 250 ms for paint
delivery, then clicks an internal link to finalize LCP. The crawl checks the
HTTP 204 responses, LCP against the browser's paint observer, and the entry
and destination labels. The click from home opens Projects. Other pages go
back home. Only the document loads are ranked. ROUTE estimates the time from
a router update to the second animation frame, excluding late image loads.
It is separate from the browser's load event and Core Web Vitals.

The chart uses nearest-rank percentiles. The phase boundaries are independent
medians. Resource bars show request start through response end for one actual
median-LCP visit. Requests overlap. Encoded sizes exclude response headers.
The opening status text can be the first contentful paint while the app is
still starting.

## Collect ongoing measurements

Use `make start` to run the existing self-hosted Compose services. The
instrumented site posts numeric measurements, public canonical paths,
ratings and navigation types to `/metrics`. The client filters out unknown
and private routes and excludes query strings and fragments from metric labels.
Resource and element attribution stays local to the crawl. The reporter loads
asynchronously, so very early clicks can precede route monitoring.

Open [VMUI](http://localhost:8428/vmui) and graph these queries separately.
They show rolling 75th percentiles by label set. For the first query, each
path has one series because navigation and rating are fixed.

```promql
quantile_over_time(0.75, page_load_ms{nav_type="navigate"}[24h])
quantile_over_time(0.75, page_route_ms{nav_type="spa"}[24h])
```

The standalone site remains opt-in. See [deployment settings](README.md#supported-runtime).
Keep the database and query UI private. Before enabling visitor collection on
a public deployment, limit request rates and sizes, restrict path labels at
ingest, and review log and data retention. The public collector accepts
client-supplied labels. Data from it should be treated as untrusted.

## Local baseline · 2026-12-31

Seven cold visits per profile per path in Chromium 161, 98 visits total.
Times are in milliseconds. Load is the end of the browser's load event.
LCP is largest contentful paint. All columns are medians except the last.

| Page | Local load | Local LCP | 5 Mbps load | 5 Mbps LCP | 5 Mbps p75 LCP |
| --- | ---: | ---: | ---: | ---: | ---: |
| / | 42 | 108 | 746 | 812 | 816 |
| /projects | 31 | 76 | 248 | 300 | 300 |
| /projects/api-generator | 29 | 68 | 245 | 308 | 308 |
| /articles | 29 | 64 | 246 | 288 | 308 |
| /articles/git-ten-commandments | 28 | 60 | 249 | 300 | 300 |
| /articles/let-the-event-pick-the-destination | 27 | 60 | 247 | 288 | 300 |
| /resume | 38 | 68 | 350 | 304 | 308 |

On the constrained profile, all pages received the first byte at about 81–82 ms.
The homepage stood out after that. In its median-LCP visit the main script
finished at 237 ms. The 248 KiB lab image started at 249 ms, finished at
744 ms and painted at 812 ms. The other pages painted text as their largest
element. The résumé illustrates why both metrics matter. Its content painted
before the browser finished loading the document.

A separate experiment alternated seven cold homepage visits per variant on
the constrained connection. Adding the response header
`Link: </builders-lab-dark.jpg>; rel=preload; as=image` moved median image
request start from 248 to 90 ms, load from 745 to 647 ms, and LCP from 804
to 712 ms. Median first contentful paint stayed at 216 ms, though the main
script finished 49 ms later. Test a homepage-only hint and a smaller image
next. Avoid preloading this image on other routes that share the HTML shell.
The experiment changed only a temporary preview.

These small synthetic samples help prioritize experiments. Visitor devices,
real network conditions, caching and production server compression can all
change the results.
