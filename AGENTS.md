# AGENTS.md

Instructions for AI coding tools working in this repository.

## Sitemap

You **must keep `sitemap.xml` updated whenever routes or pages are added, removed, or renamed**.

The sitemap lives at `public/sitemap.xml` and is published at `https://josemleon.com/sitemap.xml`. Use canonical apex-domain URLs (`https://josemleon.com/...`, without `www`). Include every current public page. Do not list private or auth-only paths such as `/workspace`, `/callback`, or `/oidc/`.

When public routes change, also keep `public/robots.txt` pointing at `Sitemap: https://josemleon.com/sitemap.xml`. `tests/sitemap.test.js` checks that the sitemap lists the current public pages.

## llms.txt

Keep `src/lib/llms.js` and `public/llms.txt` in sync. `npm run generate:llms` (also run by `npm run build`) writes `public/llms.txt` from that module. List published Substack posts with their Substack URLs and public projects only. Every `github.com` URL in the file must be one of the approved public repos. `tests/llms.test.js` checks the generated file.
