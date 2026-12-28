# AGENTS.md

Instructions for AI coding tools working in this repository.

## Sitemap

You **must keep `sitemap.xml` updated whenever routes or pages are added, removed, or renamed**.

The sitemap lives at `public/sitemap.xml` and is published at `https://josemleon.com/sitemap.xml`. Use canonical apex-domain URLs (`https://josemleon.com/...`, without `www`). Include every current public page. Do not list private or auth-only paths such as `/workspace`, `/callback`, or `/oidc/`. Do not list redirected writing paths such as `/articles` or `/blog`; those URLs 301 to `https://leonj1.substack.com`.

When public routes change, also keep `public/robots.txt` pointing at `Sitemap: https://josemleon.com/sitemap.xml`. `tests/sitemap.test.js` checks that the sitemap lists the current public pages.
