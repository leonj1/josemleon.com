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
The reporter discards the sample if the tab is hidden at any point during
that interval. ROUTE is separate from the browser's load event and Core Web Vitals.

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

## Homepage image experiment

The original browser code inserted the same image tag in both layouts.
[`scripts/hero/main.blood`](scripts/hero/main.blood) now generates their
shared markup and the JPEG ahead of time. It reads the original outside
`public/`, checks the aspect ratio and uses
[Blood's image package](https://github.com/anomalyco/blood/blob/v0.0.28/pkg/image/README.md)
to encode a 1280 × 720 JPEG at quality 85 with 4:2:0 chroma subsampling.
The download shrank from 253,893 to 123,832 bytes (51.2%). The encoding is
lossy. FFmpeg measured structural similarity (SSIM) of 0.976 against the
original, where 1 would indicate identical frames.

Both Nginx templates now send a preload hint only for requests to `/`.
It lets the browser start the image before the app renders. Nginx cannot
see URL fragments, so legacy links such as `/#git` can still preload the
image before the app redirects. In-app navigation uses the same JPEG.

### Reproduce

The generated files are checked in. Regular Vite and Docker builds require
no Blood installation. To change the artwork or encoding, install
[Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28)
and its native compiler prerequisites, then run the following from the site root.

```sh
(cd scripts/hero && blood pkg fetch)
npm run hero
```

The generator always reads `scripts/hero/original.jpg`. Its test checks both
generated files against the source and verifies the decoded dimensions.
After installing the crawl dependencies above, run the comparison and full crawl.

```sh
npm run perf -- --compare-hero
npm run perf
```

### Results on 2026-12-31

The comparison rotates four variants for seven rounds in fresh Chromium 161
contexts at 1365 × 768, 5 Mbps and 80 ms latency. All use the same app bundle
and URL. The preview varies only the JPEG bytes and the root response's Link
header. The crawl verifies one image request on home, none on other initial
loads, and that the image remains the largest paint on home. Individual
comparison samples are in `performance.local/hero.json`. Times are medians
in milliseconds except the last column.

| Homepage variant | JPEG start | JPEG end | FCP | Load | LCP | p75 LCP |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original JPEG | 251 | 747 | 220 | 749 | 816 | 820 |
| Blood JPEG | 246 | 534 | 216 | 535 | 596 | 600 |
| Original JPEG + preload | 89 | 644 | 220 | 646 | 720 | 724 |
| Blood JPEG + preload | 89 | 433 | 224 | 435 | 500 | 504 |

The smaller JPEG saved 220 ms of LCP (27%). With preloading, the total
saving was 316 ms (39%). The main script finished later with both changes
(284 vs 239 ms) while first paint moved by 4 ms. The improvement comes
from fewer bytes and earlier discovery. This experiment gives no evidence
of a language runtime speed advantage. Blood runs offline and visitors
download no additional code. The six other routes painted text and showed
no comparable image bottleneck.

### Full crawl after the change

The independent 98-visit rerun collected 490 measurements. The two sets
of homepage medians differ slightly because the full crawl rotates pages
and the comparison rotates image variants. All times are in milliseconds.

| Page | Local load | Local LCP | 5 Mbps load | 5 Mbps LCP | 5 Mbps p75 LCP |
| --- | ---: | ---: | ---: | ---: | ---: |
| / | 34 | 92 | 434 | 488 | 504 |
| /projects | 27 | 64 | 251 | 300 | 304 |
| /projects/api-generator | 26 | 60 | 251 | 308 | 308 |
| /articles | 27 | 60 | 249 | 296 | 308 |
| /articles/git-ten-commandments | 28 | 60 | 250 | 296 | 300 |
| /articles/let-the-event-pick-the-destination | 25 | 64 | 249 | 300 | 300 |
| /resume | 42 | 68 | 349 | 304 | 304 |

Compared with the first full crawl, median constrained homepage LCP
fell from 812 to 488 ms. Changes on the other routes ranged from −4 to
+12 ms. Seven visits per condition are too few to attribute those small
differences to the change. Check visitor data after deployment.
