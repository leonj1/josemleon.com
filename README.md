# josemleon.com

Personal site for Jose M. Leon. The homepage is a Dark Precision Studio
builder's lab: a full-viewport room illustration with hotspot pins for
Projects, Resume, and Articles. Section pages are dark editorial
views with a **Back to Lab** link.

Pages use clean paths (`/projects`, `/articles`, `/resume`).
Older `/Blog` and `/Blog/<slug>` URLs 301 to `/articles` and `/articles/<slug>`
in nginx (`nginx/legacy-redirects.conf`). Explorer hashes (`/#git`,
`/#api-generator`) are still rewritten on load (`src/lib/legacy-route.js`).
Each public page sets `<link rel="canonical">` to its `https://josemleon.com`
sitemap URL.

| Path | Purpose |
|------|---------|
| `index.html` | App shell markup |
| `src/style.css` | Lab and editorial styles |
| `src/lib/content.js` | Resume, projects, writing, and verified links |
| `src/lib/llms.js` | Source data for `/llms.txt`. `npm run build` regenerates `public/llms.txt` from this file |
| `src/lib/site.js` | Lobby, section pages, and client-side routing |
| `src/main.js` | Vite entry: legacy redirect, styles, site, optional Web Vitals |
| `scripts/hero/` | Blood source and original artwork for the [homepage image](PERFORMANCE.md#homepage-image-experiment) |
| `public/builders-lab-dark.jpg`, `src/lib/lab-image.html` | Generated JPEG and shared image markup. Regenerate with `npm run hero` |
| `tests/` | `node --test` unit tests and Fakes |

Local dev: `npm install && npm run dev`. Checks: `npm run lint && npm run typecheck && npm test`.

## Google sign-in

**Sign in with Google** opens the identity provider’s hosted sign-in page.
The public OIDC client in `src/lib/auth.js` uses authorization code flow with
PKCE and requests `openid profile email`. The provider also requires a
`resource`, so the request names the existing ChatGPT probe audience. The
site requests no probe scopes and never calls that API.

Only the verified address `leonj1@gmail.com` can sign in. The site backend
(`server/auth.js`) exchanges the code at `POST /oidc/token` and checks the
issuer's signature, client ID, expiration and account before releasing tokens.
If the ID token omits email claims, the backend requires a verified address
from the issuer's UserInfo endpoint for the same subject. A denied login
returns 403 and leaves the public portfolio available. Failed `/oidc/token`
and `/oidc/session` requests write a JSON line to stderr for Railway logs.
Those lines name the failed check and never include tokens, codes, or PKCE
verifiers.

The registered callback is `https://josemleon.com/callback`. The identity
provider’s issuer identifier ends with a trailing slash; the callback accepts
that `iss` value and the site authority without the slash. Failed sign-in
shows a short client-side reason in the banner, never codes, state, or tokens.
The browser checks saved sessions with `POST /oidc/session` before restoring them.
Sign-out returns to `https://josemleon.com/`. The `/workspace` placeholders
are part of the static HTML. Any future private data needs its own authorized
backend route.

Deploy the complete site image. Both Nginx configurations route `/oidc/` to
a local Node process over a Unix socket. Vite development and preview use
the same backend handler. No client secret or metrics service is required.

Localhost is unregistered. For a Vite preview, first register the HTTPS
origin’s `/callback` and `/` as redirect and post-logout URLs. Set
`VITE_OIDC_ORIGIN` to that origin without a trailing slash before running
Vite or building the preview. The default is `https://josemleon.com`.

## Performance metrics (self-hosted Web Vitals)

See the [measurement plan and local baseline](PERFORMANCE.md) for the
repeatable Playwright crawl and interactive page report (`npm run perf`).

When enabled, the SPA reports Web Vitals and page timings, sending one beacon per
metric to `POST /metrics`. In the local docker compose stack, nginx proxies
that endpoint to the `metrics-ingest` service, which converts each beacon into
a Prometheus exposition line and writes it to VictoriaMetrics. Everything is
self-hosted under docker compose — no third-party calls. For the ingest
service's own unit-test and contract-test workflow, see
[metrics-ingest/README.md](metrics-ingest/README.md).

### Running the stack — Make targets

| Target | What it does |
|--------|--------------|
| `make build` | `docker compose build` |
| `make start` | `docker compose up -d` — site on `http://localhost:8099`, metrics-ingest on `127.0.0.1:9091` (localhost-only), VictoriaMetrics on port `8428` (LAN-accessible; the query API has no auth, so never forward 8428 beyond the local network) |
| `make stop` | `docker compose down` — it never passes `-v`, so metrics data is kept |
| `make restart` | stop then start — data survives (see retention below) |
| `make test` | ingest build + unit tests plus site lint + typecheck; no docker needed |
| `make test-contract` | brings the compose stack up, runs the contract test against the real VictoriaMetrics, tears the stack down — **on failure the stack is deliberately left running for debugging; tear it down with `make stop`** |

### Metrics captured

| Series | Metric |
|--------|--------|
| `web_vitals_lcp_ms` | Largest Contentful Paint |
| `web_vitals_inp_ms` | Interaction to Next Paint |
| `web_vitals_cls` | Cumulative Layout Shift |
| `web_vitals_ttfb_ms` | Time to First Byte |
| `web_vitals_fcp_ms` | First Contentful Paint |
| `page_load_ms` | Document navigation through load event completion |
| `page_route_ms` | Client-side route render estimate |

Each series includes `path`, `rating` and `nav_type`. Document metrics use the
initial public page and navigation type (`navigate`, `reload`, `back-forward`,
or `prerender`). Route metrics use the destination path and `spa`. Custom
timings are `unrated`. Web Vitals use `good`, `needs-improvement` or `poor`.
INP requires a user interaction.

### Viewing in vmui

With the stack up, open `http://localhost:8428/vmui` (or `http://<server-lan-ip>:8428/vmui`
from another machine on the network) and query any series.
Example PromQL for p75 LCP over the last 7 days, split by path, rating and navigation type:

```
quantile_over_time(0.75, web_vitals_lcp_ms[7d])
```

### Querying over HTTP

```sh
curl 'http://127.0.0.1:8428/api/v1/query?query=web_vitals_lcp_ms&latency_offset=1s'
```

VictoriaMetrics' default `-search.latencyOffset` is 30s, so instant queries
silently omit samples younger than 30 seconds unless `latency_offset=1s` is
appended (or you wait 30s).

### Retention and storage

VictoriaMetrics runs with `-retentionPeriod=12` (12 months). Data lives in the
named docker volume `vm-data` (mounted at `/victoria-metrics-data`), so it
survives `make restart` and `make stop`/`make start`. `make stop` never passes
`-v` — deleting data requires explicitly removing the `vm-data` volume.

### Supported runtime

The site image runs standalone with no environment variables; `PORT` defaults
to `80`:

```sh
docker build -t site .
docker run --rm -p 8080:80 site
```

The `/metrics` proxy is disabled by default. Set `METRICS_PROXY=1` to enable
it. When enabled, `INGEST_PORT` is required and `INGEST_HOST` defaults to
`metrics-ingest`; the container must be attached to a network where that host
resolves:

```sh
docker run --rm -p 8080:80 \
  -e METRICS_PROXY=1 \
  -e INGEST_PORT=9091 \
  -e INGEST_HOST=metrics-ingest \
  site
```

The local compose `site` service sets `METRICS_PROXY=1` and
`INGEST_PORT=9091`, preserving the `/metrics` connection to the
`metrics-ingest` service. Use the Make targets above for the supported local
metrics stack.

Metrics are a local-compose-only concern: the production frontend bundle
contains no web-vitals/beacon code unless the image is built with the
`ENABLE_METRICS=1` build arg (compose passes it; `docker build` defaults it
to `0`, so a plain build ships a metrics-free bundle).

```sh
docker build --build-arg ENABLE_METRICS=1 -t site-with-metrics .
```

In `npm run dev`, the vitals reporter stays on through the existing Vite
`/metrics` proxy regardless of the flag.

<!-- No-op change to confirm push and merge access. -->
