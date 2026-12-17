#!/usr/bin/env node
/**
 * Builds the static German and English pages of prunex.ai.
 *
 *   src/index.html, src/pages/**   templates (edit these)
 *   resources/i18n/{de,en}.json    the text for each language
 *   resources/components/*.html    header, footer, cookie banner
 *
 * Output (committed, served by GitHub Pages):
 *   /index.html, /pages/**         German (default language)
 *   /en/index.html, /en/pages/**   English
 *   /sitemap.xml
 *
 * Blog articles (<html data-content-lang="en">) exist in English only and are
 * written once, to /pages/blog/.
 *
 * Every page gets the header, footer and translated text in its raw HTML, so
 * crawlers that don't run JavaScript (Bing, LinkedIn, AI assistants) see the
 * right language, plus per-language title, description, canonical, hreflang,
 * Open Graph and JSON-LD.
 *
 * Run: npm run build   (no network needed after npm install)
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, relative, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://prunex.ai';
const LANGS = ['de', 'en'];
const DEFAULT_LANG = 'de';
const TODAY = new Date().toISOString().slice(0, 10);

const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const dict = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(read(`resources/i18n/${l}.json`))]));
const components = {
  'site-header': read('resources/components/header.html'),
  'site-footer': read('resources/components/footer.html'),
  'site-cookie-banner': read('resources/components/cookie-banner.html'),
};

// SEO key, sitemap priority and change frequency for each translated page.
const PAGES = {
  'index.html': ['home', '1.0', 'weekly'],
  'pages/offerings.html': ['offerings', '0.9', 'monthly'],
  'pages/ki-check.html': ['ki_check', '0.9', 'monthly'],
  'pages/why-prunex.html': ['why_prunex', '0.8', 'monthly'],
  'pages/assessment.html': ['assessment', '0.8', 'monthly'],
  'pages/demo-chat.html': ['demo', '0.7', 'monthly'],
  'pages/blog.html': ['blog', '0.7', 'weekly'],
  'pages/about.html': ['about', '0.6', 'monthly'],
  'pages/contact.html': ['contact', '0.6', 'yearly'],
  'pages/partners.html': ['partners', '0.5', 'yearly'],
  'pages/privacy.html': ['privacy', '0.2', 'yearly'],
  'pages/cookies.html': ['cookies', '0.2', 'yearly'],
};

function t(lang, key) {
  let v = dict[lang];
  for (const part of key.split('.')) {
    if (v && typeof v === 'object' && part in v) v = v[part];
    else return null;
  }
  return typeof v === 'string' ? v : null;
}

// URL path a page is served at, e.g. ('pages/about.html', 'en') -> '/en/pages/about.html'
function urlPath(page, lang) {
  const p = page === 'index.html' ? '' : page;
  return (lang === DEFAULT_LANG ? '/' : `/${lang}/`) + p;
}

function walk(dir) {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const rel = posix.join(dir, name);
    return statSync(join(ROOT, rel)).isDirectory() ? walk(rel) : rel.endsWith('.html') ? [rel] : [];
  });
}

const isExternal = (u) => /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u) || u.startsWith('{{');

// Resolve a link in a template to a site path, then point page links at the
// page's language version.
function rewriteUrl(url, page, lang) {
  if (!url || isExternal(url)) return url;
  const [pathAndQuery, hash = ''] = url.split('#');
  const [p, query = ''] = pathAndQuery.split('?');
  let abs = p.startsWith('/') ? p : posix.normalize(posix.join('/', posix.dirname(page), p));
  if (abs.endsWith('/index.html')) abs = abs.slice(0, -'index.html'.length);
  const target = abs === '/' ? 'index.html' : abs.slice(1);
  if (PAGES[target]) abs = urlPath(target, lang);
  return abs + (query ? `?${query}` : '') + (hash ? `#${hash}` : '');
}

function applyTranslations(document, lang) {
  const each = (attr, fn) => document.querySelectorAll(`[${attr}]`).forEach((el) => {
    const v = t(lang, el.getAttribute(attr));
    if (v !== null) fn(el, v);
  });
  each('data-i18n', (el, v) => { el.textContent = v; });
  each('data-i18n-html', (el, v) => { el.innerHTML = v; });
  each('data-i18n-placeholder', (el, v) => el.setAttribute('placeholder', v));
  each('data-i18n-label', (el, v) => el.setAttribute('aria-label', v));
  each('data-i18n-content', (el, v) => el.setAttribute('content', v));
}

function el(document, tag, attrs) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function jsonLd(key, page, lang) {
  const url = ORIGIN + urlPath(page, lang);
  const title = t(lang, `seo.${key}.title`);
  const desc = t(lang, `seo.${key}.desc`);
  const short = title.split(' | ')[0];
  const org = {
    '@type': 'Organization', '@id': `${ORIGIN}/#organization`, name: 'Prunex', legalName: 'Prunex UG',
    url: `${ORIGIN}/`,
    logo: { '@type': 'ImageObject', url: `${ORIGIN}/resources/images/logo.png`, width: 640, height: 640 },
    email: 'n.khamash@prunex.ai', sameAs: ['https://www.linkedin.com/company/prunex'],
    description: 'Prunex builds a self-hosted AI compliance gateway that enforces GDPR and EU AI Act controls on employee and application use of LLMs.',
    areaServed: ['DE', 'AT', 'CH', 'EU'], knowsLanguage: ['de', 'en'],
    memberOf: { '@type': 'Organization', name: 'NVIDIA Inception', url: 'https://www.nvidia.com/en-us/startups/' },
  };
  const app = {
    '@type': 'SoftwareApplication', '@id': `${ORIGIN}/#software`, name: 'Prunex AI Compliance Gateway',
    alternateName: 'Prunex KI-Gateway', applicationCategory: 'SecurityApplication',
    applicationSubCategory: 'AI governance and data loss prevention',
    operatingSystem: 'Linux (Docker, Kubernetes); browser extension for Firefox and Chrome',
    description: 'Self-hosted gateway between staff, apps and LLMs such as ChatGPT, Claude, Gemini and Copilot. It detects and redacts personal data, enforces AI usage policies, discovers shadow AI, applies EU AI Act Art. 50 transparency labels and keeps an audit-ready log.',
    featureList: ['PII detection and redaction (DE/EN)', 'Policy enforcement for LLM prompts and files', 'Shadow AI discovery',
      'EU AI Act Art. 50 transparency labelling', 'Audit log and compliance evidence export', 'Self-hosted, no data leaves your network'],
    inLanguage: ['de', 'en'], url: ORIGIN + urlPath('pages/offerings.html', lang),
    publisher: { '@id': `${ORIGIN}/#organization` }, provider: { '@id': `${ORIGIN}/#organization` },
  };
  const site = { '@type': 'WebSite', '@id': `${ORIGIN}/#website`, url: `${ORIGIN}/`, name: 'Prunex', inLanguage: ['de', 'en'], publisher: { '@id': `${ORIGIN}/#organization` } };
  const wp = { '@type': 'WebPage', '@id': `${url}#webpage`, url, name: title, description: desc, inLanguage: lang, isPartOf: { '@id': `${ORIGIN}/#website` } };
  let graph = [wp];
  if (key === 'home') graph = [org, site, app, wp];
  else if (key === 'offerings') graph = [app, wp];
  else if (key === 'about') { wp['@type'] = 'AboutPage'; wp.about = { '@id': `${ORIGIN}/#organization` }; graph = [org, wp]; }
  else if (key === 'contact') wp['@type'] = 'ContactPage';
  else if (key === 'blog') wp['@type'] = 'CollectionPage';
  else if (key === 'assessment' || key === 'ki_check') {
    graph = [{ '@type': 'WebApplication', name: short, url, applicationCategory: 'BusinessApplication', operatingSystem: 'Any (web browser)',
      isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' }, inLanguage: lang, provider: { '@id': `${ORIGIN}/#organization` } }, wp];
  }
  if (key !== 'home') {
    graph.push({ '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Prunex', item: ORIGIN + urlPath('index.html', lang) },
      { '@type': 'ListItem', position: 2, name: short.split(' – ')[0], item: url },
    ] });
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2);
}

function setSeoHead(document, key, page, lang) {
  const head = document.head;
  head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang], meta[property="og:url"], meta[property="og:locale"], meta[property="og:locale:alternate"], script[type="application/ld+json"]')
    .forEach((n) => n.remove());
  const add = (node) => { head.appendChild(document.createTextNode('  ')); head.appendChild(node); head.appendChild(document.createTextNode('\n')); };
  add(el(document, 'link', { rel: 'canonical', href: ORIGIN + urlPath(page, lang) }));
  for (const l of LANGS) add(el(document, 'link', { rel: 'alternate', hreflang: l, href: ORIGIN + urlPath(page, l) }));
  add(el(document, 'link', { rel: 'alternate', hreflang: 'x-default', href: ORIGIN + urlPath(page, DEFAULT_LANG) }));
  add(el(document, 'meta', { property: 'og:url', content: ORIGIN + urlPath(page, lang) }));
  add(el(document, 'meta', { property: 'og:locale', content: lang === 'de' ? 'de_DE' : 'en_GB' }));
  add(el(document, 'meta', { property: 'og:locale:alternate', content: lang === 'de' ? 'en_GB' : 'de_DE' }));
  const img = `${ORIGIN}/resources/images/${lang === 'de' ? 'og-image.png' : `og-image-${lang}.png`}`;
  head.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]').forEach((n) => n.setAttribute('content', img));
  head.querySelectorAll('meta[property="og:image:alt"]').forEach((n) => n.setAttribute('content',
    lang === 'de' ? 'Prunex – KI-Gateway für DSGVO und EU AI Act' : 'Prunex – AI gateway for GDPR and the EU AI Act'));
  const ld = el(document, 'script', { type: 'application/ld+json' });
  ld.textContent = `\n${jsonLd(key, page, lang)}\n  `;
  add(ld);
}

function render(page, lang, { singleLang = false } = {}) {
  const src = read(`src/${page}`);
  const { document } = parseHTML(src);

  for (const [id, html] of Object.entries(components)) {
    const slot = document.getElementById(id);
    if (slot) slot.outerHTML = html.replace(/\{\{BASE\}\}/g, '/');
  }
  applyTranslations(document, lang);

  // Links and assets become root-relative; page links go to this language.
  document.querySelectorAll('[href], [src], form[action]').forEach((n) => {
    for (const attr of ['href', 'src', 'action']) {
      if (n.hasAttribute(attr)) n.setAttribute(attr, rewriteUrl(n.getAttribute(attr), page, lang));
    }
  });

  // Language switch: links to this page in the other language.
  document.querySelectorAll('.lang-btn[data-lang]').forEach((btn) => {
    const l = btn.getAttribute('data-lang');
    const a = el(document, 'a', { class: `lang-btn${l === lang ? ' active' : ''}`, 'data-lang': l, hreflang: l, lang: l });
    a.setAttribute('href', singleLang ? urlPath('pages/blog.html', l) : urlPath(page, l));
    if (l === lang) a.setAttribute('aria-current', 'true');
    a.textContent = btn.textContent;
    btn.replaceWith(a);
  });

  const html = document.documentElement;
  html.setAttribute('lang', lang);
  html.setAttribute('data-static-lang', lang);
  if (!singleLang) setSeoHead(document, PAGES[page][0], page, lang);

  const out = `<!DOCTYPE html>\n${html.outerHTML}\n`;
  const dest = join(ROOT, lang === DEFAULT_LANG || singleLang ? '' : lang, page);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, `<!-- Built by tools/build.mjs from src/${page}. Edit the template, not this file. -->\n${out}`);
  return relative(ROOT, dest);
}

// ---- build ----
const templates = walk('src').map((p) => p.slice('src/'.length));
for (const lang of LANGS) if (lang !== DEFAULT_LANG && existsSync(join(ROOT, lang))) rmSync(join(ROOT, lang), { recursive: true });

const singleLangPages = [];
const written = [];
for (const page of templates) {
  const contentLang = /<html[^>]*data-content-lang="([a-z]+)"/.exec(read(`src/${page}`));
  if (contentLang) {
    written.push(render(page, contentLang[1], { singleLang: true }));
    singleLangPages.push(page);
  } else {
    if (!PAGES[page]) throw new Error(`src/${page}: add it to PAGES in tools/build.mjs (SEO key, priority, changefreq)`);
    for (const lang of LANGS) written.push(render(page, lang));
  }
}

// sitemap.xml: both languages with hreflang alternates, plus English-only articles.
const urls = [];
for (const [page, [, priority, changefreq]] of Object.entries(PAGES)) {
  const alts = [...LANGS.map((l) => [l, urlPath(page, l)]), ['x-default', urlPath(page, DEFAULT_LANG)]]
    .map(([l, p]) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${ORIGIN}${p}"/>`).join('\n');
  for (const lang of LANGS) {
    urls.push(`  <url>\n    <loc>${ORIGIN}${urlPath(page, lang)}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n${alts}\n  </url>`);
  }
}
for (const page of singleLangPages) {
  urls.push(`  <url>\n    <loc>${ORIGIN}/${page}</loc>\n    <changefreq>yearly</changefreq>\n    <priority>0.6</priority>\n  </url>`);
}
writeFileSync(join(ROOT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`);

console.log(`Built ${written.length} pages and sitemap.xml (${urls.length} URLs).`);
