import {
  apiGenerator,
  articleBySlug,
  articles,
  featuredWork,
  isExternalArticle,
  links,
  resume,
  socialLinks,
  zones,
} from './content.js';
import { applyCanonical } from './canonical.js';
import { matchRoute, normalizePath, pathForHash } from './routes.js';

const MOBILE_QUERY = '(max-width: 767px)';

/**
 * @param {string} value
 */
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function socialList(className = 'social-list') {
  return `<ul class="${className}">${socialLinks.map((item) => (
    `<li><a href="${escapeHTML(item.href)}"${item.href.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${escapeHTML(item.label)}</a></li>`
  )).join('')}</ul>`;
}

function navHTML(section) {
  const item = (href, label, id) => {
    const current = section === id ? ' aria-current="page"' : '';
    return `<a href="${href}" data-nav="${id}"${current}>${label}</a>`;
  };
  return `
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-nav">
      <a class="brand" href="/" data-nav="home">Jose M. Leon</a>
      <nav class="nav-links" aria-label="Primary">
        ${item('/projects', 'Projects', 'projects')}
        ${item('/articles', 'Articles', 'articles')}
        ${item('/resume', 'Resume', 'resume')}
        <a href="${links.github}" target="_blank" rel="noopener noreferrer">GitHub</a>
        <button class="account-button" id="login" type="button">Sign in with Google</button>
      </nav>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="mobile-nav" id="nav-toggle">Menu</button>
    </header>
    <nav class="mobile-nav" id="mobile-nav" hidden aria-label="Primary">
      ${item('/projects', 'Projects', 'projects')}
      ${item('/articles', 'Articles', 'articles')}
      ${item('/resume', 'Resume', 'resume')}
      <a href="${links.github}" target="_blank" rel="noopener noreferrer">GitHub</a>
      <button class="account-button" id="login-mobile" type="button">Sign in with Google</button>
    </nav>
  `;
}

function introCard(mobile = false) {
  const explore = mobile
    ? 'Choose a card below to explore, or use the menu above.'
    : 'Hover around the room to explore, or jump straight in above.';
  return `
    <section class="intro-card">
      <p class="eyebrow">JOSEMLEON.COM</p>
      <h1>Building reliable systems in TypeScript, Rust, and Go.</h1>
      <p>Writing about shipping fast, making small changes, and the craft of software. ${explore}</p>
    </section>
  `;
}

function hotspotHTML(zone) {
  return `
    <a class="hotspot" href="${zone.href}" data-zone="${zone.id}" data-place="${zone.place}" style="--x:${zone.x}%;--y:${zone.y}%">
      <span class="pin" aria-hidden="true"><span class="ring"></span><span class="core"></span></span>
      <span class="hotspot-label"><span class="n">${zone.n}</span>${escapeHTML(zone.label)}</span>
      <span class="preview-card" role="tooltip">
        <span class="kicker">${escapeHTML(zone.kicker)}</span>
        <strong>${escapeHTML(zone.title)}</strong>
        <span class="preview-copy">${escapeHTML(zone.blurb)}</span>
        <span class="cta">${escapeHTML(zone.cta)}</span>
      </span>
    </a>
  `;
}

function lobbyDesktop() {
  return `
    <div class="lab-lobby" data-view="desktop">
      <div class="lab-scene">
        <img src="/builders-lab-dark.jpg" alt="A dark three-wall builder's lab with a coding desk, writing table, framed resume, and maker workbench." width="1280" height="720">
        <div class="hotspot-layer">
          ${zones.map(hotspotHTML).join('')}
        </div>
      </div>
      ${introCard(false)}
    </div>
  `;
}

function lobbyMobile() {
  return `
    <div class="lab-mobile" data-view="mobile">
      <figure class="lab-banner">
        <img src="/builders-lab-dark.jpg" alt="A dark three-wall builder's lab with a coding desk, writing table, framed resume, and maker workbench." width="1280" height="720">
      </figure>
      ${introCard(true)}
      <div class="stack-cards">
        ${zones.map((zone) => `
          <a class="stack-card" href="${zone.href}">
            <span class="kicker">${zone.n} · ${escapeHTML(zone.kicker)}</span>
            <strong>${escapeHTML(zone.label)}</strong>
            <span>${escapeHTML(zone.blurb)}</span>
            <span class="cta">${escapeHTML(zone.cta)}</span>
          </a>
        `).join('')}
      </div>
      ${socialList('social-list mobile-social')}
    </div>
  `;
}

function pageChrome(title, kicker, body) {
  return `
    <main id="main" class="editorial" tabindex="-1">
      <p class="back-row"><a class="back-link" href="/">← Back to Lab</a></p>
      <p class="eyebrow">${escapeHTML(kicker)}</p>
      <h1>${escapeHTML(title)}</h1>
      ${body}
      <footer class="page-footer">
        ${socialList()}
        <p class="fine-print">RPI Computer Science · New York City</p>
      </footer>
    </main>
  `;
}

function projectsPage() {
  const cards = featuredWork.map((item) => `
      <article class="work-card">
        <p class="kicker">${escapeHTML(item.language)} · ${escapeHTML(item.visibility)}</p>
        <h2>${escapeHTML(item.name)}</h2>
        <p>${escapeHTML(item.summary)}</p>
        <a href="${escapeHTML(item.href)}" target="_blank" rel="noopener noreferrer">Open on GitHub →</a>
      </article>
    `).join('');
  return pageChrome('GitHub & Projects', 'Selected work', `
    <p class="lede">TypeScript, Rust, and Go. The workshop lives on <a href="${links.github}" target="_blank" rel="noopener noreferrer">github.com/leonj1</a>.</p>
    <div class="work-grid">${cards}</div>
  `);
}

function apiGeneratorPage() {
  const rows = apiGenerator.endpoints.map(([method, path, purpose]) => (
    `<tr><td>${escapeHTML(method)}</td><td><code>${escapeHTML(path)}</code></td><td>${escapeHTML(purpose)}</td></tr>`
  )).join('');
  return pageChrome(apiGenerator.title, 'Project', `
    <p class="lede">${escapeHTML(apiGenerator.tagline)}</p>
    <p>${escapeHTML(apiGenerator.summary)}</p>
    <h2>Generate a client</h2>
    <pre><code>${escapeHTML(apiGenerator.generateExample)}</code></pre>
    <h2>Use it in your application</h2>
    <pre><code>${escapeHTML(apiGenerator.useExample)}</code></pre>
    ${apiGenerator.notes.map((note) => `<p>${escapeHTML(note)}</p>`).join('')}
    <table class="facts">
      <thead><tr><th>Method</th><th>Endpoint</th><th>Purpose</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p><a href="/projects">← All projects</a></p>
  `);
}

function articlesPage() {
  const items = articles.map((article) => {
    const external = isExternalArticle(article);
    const href = external ? article.href : `/articles/${article.slug}`;
    const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
    const hosted = external && article.hostedOn
      ? ` · ${escapeHTML(article.hostedOn)}`
      : '';
    const source = external
      ? `<p class="article-source"><a href="${escapeHTML(href)}"${attrs}>Read on ${escapeHTML(article.hostedOn || 'Substack')} →</a></p>`
      : '';
    return `
    <article class="article-card">
      <p class="kicker">${escapeHTML(article.category)}${hosted} · <time datetime="${article.isoDate}">${escapeHTML(article.date)}</time></p>
      <h2><a href="${escapeHTML(href)}"${attrs}>${escapeHTML(article.title)}</a></h2>
      <p>${escapeHTML(article.excerpt)}</p>
      ${source}
    </article>
  `;
  }).join('');
  return pageChrome('Articles', 'Writing', `
    <p class="lede">Notes on technology and travel. Recent posts are hosted on <a href="${links.substack}" target="_blank" rel="noopener noreferrer">Substack</a>.</p>
    <div class="article-list">${items}</div>
  `);
}

function articlePage(slug) {
  const article = articleBySlug(slug);
  if (!article) return missingPage();
  let body = `<p class="meta">${escapeHTML(article.category)} · <time datetime="${article.isoDate}">${escapeHTML(article.date)}</time></p>`;
  if (article.commandments) {
    body += `<ol>${article.commandments.map((line) => `<li>${escapeHTML(line)}</li>`).join('')}</ol>`;
    if (article.original) {
      body += `<p><a href="${escapeHTML(article.original)}" target="_blank" rel="noopener noreferrer">View original article</a></p>`;
    }
  } else {
    body += article.paragraphs.map((paragraph) => `<p>${escapeHTML(paragraph)}</p>`).join('');
  }
  body += `<p><a href="/articles">← All articles</a></p>`;
  return pageChrome(article.title, 'Article', body);
}

function resumePage() {
  const career = resume.career.map((row) => (
    `<tr><td>${escapeHTML(row.org)}</td><td>${escapeHTML(row.detail)}</td></tr>`
  )).join('');
  const facts = resume.platform.facts.map(([label, value]) => (
    `<tr><td>${escapeHTML(label)}</td><td>${escapeHTML(value)}</td></tr>`
  )).join('');
  return pageChrome('Resume', 'Experience', `
    <div class="resume-intro">
      <img src="/jose.jpg" alt="Jose M. Leon" width="96" height="96">
      <div>
        <p class="lede">${escapeHTML(resume.headline)}</p>
        <p>Engineering leader building AI systems at institutional scale. By day at Blackstone, by night in the agent workshop.</p>
      </div>
    </div>
    <h2>Institutional scale. A builder’s mindset.</h2>
    ${resume.about.map((paragraph) => `<p>${escapeHTML(paragraph)}</p>`).join('')}
    <blockquote>${escapeHTML(resume.quote)}</blockquote>
    <p>${escapeHTML(resume.education)}</p>
    <h2>Building and leading engineering teams</h2>
    <table class="facts">
      <thead><tr><th>Organization</th><th>Experience</th></tr></thead>
      <tbody>${career}</tbody>
    </table>
    <h2>${escapeHTML(resume.platform.title)}</h2>
    <p>${escapeHTML(resume.platform.body)}</p>
    <table class="facts">
      <thead><tr><th>Measure</th><th>Result</th></tr></thead>
      <tbody>${facts}</tbody>
    </table>
    <p>My work combines AI engineering, distributed systems, and foundational security services.</p>
    <h2>Say hello.</h2>
    <p>Good conversations start here. Email <a href="${links.email}">leonj1@gmail.com</a>.</p>
  `);
}

function missingPage() {
  return pageChrome('Page not found', 'Lab', `
    <p>That page is not in the lab. Return to the lobby or use the navigation above.</p>
  `);
}

function siteFooter() {
  return `
    <footer class="site-footer">
      <p>The views expressed here are my own and do not represent those of my employer.</p>
    </footer>
  `;
}

function homePage() {
  const mobile = window.matchMedia(MOBILE_QUERY).matches;
  return `
    <main id="main" class="home-main" tabindex="-1">
      ${mobile ? lobbyMobile() : lobbyDesktop()}
    </main>
  `;
}

function renderRoute(route) {
  switch (route.name) {
    case 'home': return homePage();
    case 'projects': return projectsPage();
    case 'project': return apiGeneratorPage();
    case 'articles': return articlesPage();
    case 'article': {
      const article = articleBySlug(route.slug || '');
      if (article) {
        document.title = `${article.title} — Jose M. Leon`;
      }
      return articlePage(route.slug || '');
    }
    case 'resume': return resumePage();
    default: return missingPage();
  }
}

/**
 * @param {HTMLElement} root
 * @param {{ signedIn?: boolean, onRouteStart?: () => void }} [options]
 */
export function startSite(root, options = {}) {
  const media = window.matchMedia(MOBILE_QUERY);

  function closeMobileNav() {
    const toggle = document.getElementById('nav-toggle');
    const panel = document.getElementById('mobile-nav');
    if (!toggle || !panel) return;
    toggle.setAttribute('aria-expanded', 'false');
    panel.hidden = true;
  }

  function bindChrome() {
    const toggle = document.getElementById('nav-toggle');
    const panel = document.getElementById('mobile-nav');
    toggle?.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      if (panel) panel.hidden = open;
    });
  }

  function bindHotspots() {
    const hotspots = Array.from(root.querySelectorAll('.hotspot'));
    const clear = () => hotspots.forEach((node) => node.classList.remove('is-active'));
    hotspots.forEach((hotspot) => {
      const reveal = () => {
        clear();
        hotspot.classList.remove('preview-dismissed');
        hotspot.classList.add('is-active');
      };
      hotspot.addEventListener('mouseenter', reveal);
      hotspot.addEventListener('focus', reveal);
      hotspot.addEventListener('mouseleave', () => hotspot.classList.remove('is-active'));
      hotspot.addEventListener('blur', () => {
        hotspot.classList.remove('is-active');
        hotspot.classList.remove('preview-dismissed');
      });
    });
  }

  let renderedPath;
  function render() {
    const hashPath = pathForHash(location.hash);
    if (hashPath && normalizePath(location.pathname) === '/') {
      history.replaceState(null, '', hashPath);
    }
    const path = normalizePath(location.pathname);
    if (renderedPath !== undefined && renderedPath !== path) options.onRouteStart?.();
    renderedPath = path;
    const route = matchRoute(path);
    document.title = route.title;
    applyCanonical(document, location.pathname);
    document.body.dataset.page = route.name;
    root.innerHTML = `${navHTML(route.section)}${renderRoute(route)}${siteFooter()}`;
    for (const login of Array.from(root.querySelectorAll('#login, #login-mobile'))) {
      if (options.signedIn) login.textContent = 'Workspace';
    }
    bindChrome();
    bindHotspots();
    closeMobileNav();
    if (route.name !== 'home') {
      document.getElementById('main')?.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }

  root.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest('a');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.target === '_blank' || link.origin !== location.origin) return;
    if (link.getAttribute('href')?.startsWith('#')) return;
    const url = new URL(link.href);
    if (url.pathname === location.pathname && url.hash === location.hash) return;
    event.preventDefault();
    history.pushState(null, '', url.pathname + url.search + url.hash);
    render();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeMobileNav();
    root.querySelectorAll('.hotspot').forEach((node) => {
      node.classList.remove('is-active');
      if (node === document.activeElement || node.matches(':hover')) {
        node.classList.add('preview-dismissed');
      }
    });
  });

  window.addEventListener('popstate', render);
  media.addEventListener('change', () => {
    if (matchRoute(location.pathname).name === 'home') render();
  });

  render();
  return { render };
}
