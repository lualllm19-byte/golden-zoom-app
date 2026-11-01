'use strict';
// Static site generation: renders every page once per language (English, Arabic), fingerprints and pre-compresses assets,
// and writes sitemap.xml, robots.txt and security.txt. No dependencies. Usage: BASE_URL=https://example.com npm run build
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const here = __dirname;
const out = path.join(here, '..', 'dist');
const rd = (p) => fs.readFileSync(path.join(here, p), 'utf8');
const BASE = (process.env.BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
const conf = JSON.parse(rd('config.json'));
const meta = JSON.parse(rd('pages/meta.json'));
const AR = JSON.parse(rd('i18n/ar.json'));
const LANGS = { en: { dir: 'ltr', locale: 'en_US' }, ar: { dir: 'rtl', locale: 'ar_AR' } };
const missing = new Set();
if (Object.values(conf).some((v) => typeof v === 'string' && /\[[A-Z]|your-domain\.example/.test(v))) {
  const m = 'site/config.json still has placeholder company details (legal name, address, emails). Fill them in before launch.';
  if (process.env.NODE_ENV === 'production') { console.error(`ERROR: ${m}`); process.exit(1); }
  console.warn(`WARNING: ${m}`);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'assets'), { recursive: true });

/* ---------- assets: fingerprint + brotli/gzip ---------- */
const COMPRESS = new Set(['.css', '.js', '.svg', '.json', '.html', '.xml', '.txt']);
const assetMap = {};
const emit = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  if (COMPRESS.has(path.extname(file))) {
    fs.writeFileSync(`${file}.br`, zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }));
    fs.writeFileSync(`${file}.gz`, zlib.gzipSync(data, { level: 9 }));
  }
};
(function walk(dir, rel = '') {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name), r = rel ? `${rel}/${f.name}` : f.name;
    if (f.isDirectory()) { walk(p, r); continue; }
    const data = fs.readFileSync(p), ext = path.extname(f.name);
    const name = `${r.slice(0, -ext.length)}.${crypto.createHash('sha256').update(data).digest('hex').slice(0, 10)}${ext}`;
    assetMap[r] = name;
    emit(path.join(out, 'assets', name), data);
  }
})(path.join(here, 'assets'));
const asset = (p) => { if (!assetMap[p]) throw new Error(`missing asset ${p}`); return `/assets/${assetMap[p]}`; };

/* ---------- i18n: translate text nodes and attributes with the dictionary ---------- */
const dec = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const enc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function translate(html, page) {
  const skip = page.legal; // legal documents stay in English until a qualified translator signs off Arabic versions
  return html.split(/(<[^>]+>)/).map((seg) => {
    if (seg[0] === '<') return seg.replace(/\b(placeholder|alt|aria-label|title)="([^"]*)"/g, (m, a, v) => (AR[dec(v)] ? `${a}="${enc(AR[dec(v)]).replace(/"/g, '&quot;')}"` : m));
    const k = seg.trim();
    if (!k || k[0] === '{') return seg; // blank, or a JSON-LD data block
    const t = AR[dec(k)];
    if (t) return seg.replace(k, enc(t));
    if (!skip && /[A-Za-z]{3}/.test(k)) missing.add(dec(k));
    return seg;
  }).join('');
}

/* ---------- layout pieces ---------- */
const NAV = [['home', '', 'Home'], ['services', 'services/', 'Services'], ['apply', 'apply/', 'Apply'], ['packages', 'packages/', 'Packages'], ['explore', 'explore/', 'Explore'], ['team', 'team/', 'Team']];
const STAFF_NAV = [['account', 'app/account/', 'My account', 'ue'], ['analytics', 'app/analytics/', 'Analytics', 'ma'], ['console', 'app/console/', 'Console', 'ma']];
const SOCIAL = {
  tiktok: ['TikTok', 'M16.6 2h-3.2v13.3a2.9 2.9 0 1 1-2-2.8V9.2a6.1 6.1 0 1 0 5.2 6V8.6a7.3 7.3 0 0 0 4.2 1.3V6.7a4.2 4.2 0 0 1-4.2-4.7z'],
  facebook: ['Facebook', 'M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.3v7A10 10 0 0 0 22 12z'],
  instagram: ['Instagram', 'M12 2.2c3.2 0 3.6 0 4.8.1 3.3.1 4.8 1.7 4.9 4.9.1 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 3.2-1.7 4.8-4.9 4.9-1.3.1-1.6.1-4.8.1s-3.6 0-4.8-.1c-3.3-.1-4.8-1.7-4.9-4.9C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.8C2.4 3.9 4 2.4 7.2 2.3 8.4 2.2 8.8 2.2 12 2.2zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4zm5.2-9.4a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z'],
  x: ['X', 'M18.2 2.5h3.3l-7.2 8.3 8.5 11.2h-6.7l-5.2-6.8-6 6.8H1.6l7.7-8.8L1.2 2.5H8l4.7 6.2 5.5-6.2zm-1.2 17.5h1.8L7 4.4H5.1L17 20z'],
};
const social = () => Object.entries(SOCIAL).map(([k, [label, d]]) => `<a href="${conf.social[k] || `https://${k === 'x' ? 'x.com' : `www.${k}.com`}`}" target="_blank" rel="noopener noreferrer me" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></a>`).join('');
const URLS = (lang, p) => `/${lang}/${p}`;

function header(lang, page) {
  const other = lang === 'en' ? 'ar' : 'en';
  const items = NAV.map(([id, p, label]) => `<a href="${URLS(lang, p)}"${page.id === id ? ' class="on" aria-current="page"' : ''}>${label}</a>`).join('')
    + STAFF_NAV.map(([id, p, label, need]) => `<a class="need" data-need="${need}" href="${URLS(lang, p)}"${page.id === id ? ' class="on"' : ''}>${label}</a>`).join('');
  return `<header><div class="bar"><a class="brand" href="${URLS(lang, '')}" aria-label="Golden Zoom"><span class="lgw"><picture><source srcset="${asset('img/mark.webp')}" type="image/webp"><img src="${asset('img/mark.png')}" alt="" width="42" height="47"></picture></span><span class="bt">Golden Zoom</span></a>`
    + `<nav id="nav" aria-label="Main">${items}</nav><div class="hr"><div class="lang"><a class="${lang === 'en' ? 'on' : ''}" href="/en/${page.path}" hreflang="en" lang="en">English</a><a class="${lang === 'ar' ? 'on' : ''}" href="/ar/${page.path}" hreflang="ar" lang="ar">العربية</a></div>`
    + `<a class="btn sin" id="sin" href="${URLS(lang, 'app/login/')}">Sign in</a><button class="btn o sout" id="sout" type="button" hidden><span id="who"></span><span class="sep">·</span><span>Sign out</span></button></div></div></header>`;
}
const footer = (lang) => `<footer><div class="soc">${social()}</div><div class="copy"><a href="${URLS(lang, 'services/')}">Services</a><a href="${URLS(lang, 'apply/')}">Apply</a><a href="${URLS(lang, 'packages/')}">Packages</a><a href="${URLS(lang, 'explore/')}">Explore</a><a href="${URLS(lang, 'team/')}">Team</a></div>`
  + `<div class="copy"><a href="${URLS(lang, 'terms/')}">Terms</a><a href="${URLS(lang, 'privacy/')}">Privacy</a><a href="${URLS(lang, 'cookies/')}">Cookies</a><a href="${URLS(lang, 'disclaimer/')}">Disclaimer</a><a href="${URLS(lang, 'security/')}">Security</a><button class="lnk" id="cks" type="button">Cookie settings</button></div>`
  + `<div>© 2026 Golden Zoom, South Sudan. All rights reserved.</div></footer>`;

function jsonld(lang, page) {
  if (page.id !== 'home') return '';
  const d = { '@context': 'https://schema.org', '@type': 'ProfessionalService', name: 'Golden Zoom', url: `${BASE}/${lang}/`, logo: `${BASE}${asset('img/icon-180.png')}`, image: `${BASE}${asset('img/og.jpg')}`,
    description: meta.home[lang].d, areaServed: [{ '@type': 'Country', name: 'South Sudan' }, 'Worldwide'], address: { '@type': 'PostalAddress', addressCountry: 'SS' }, availableLanguage: ['English', 'Arabic'],
    serviceType: ['Web development', 'Mobile app development', 'Brand design', 'Photography', 'University application assistance', 'IT consulting'], sameAs: Object.values(conf.social).filter(Boolean) };
  return `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`;
}

/* ---------- render pages ---------- */
const layout = rd('templates/layout.html');
const fill = (s, vars) => s.replace(/\{\{asset:([^}]+)\}\}/g, (_, p) => asset(p)).replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
const common = { base: BASE, legalName: conf.legalName, contactEmail: conf.contactEmail, privacyEmail: conf.privacyEmail, securityEmail: conf.securityEmail, jurisdiction: conf.jurisdiction, address: conf.address };
const sitemap = [];
for (const [id, m] of Object.entries(meta)) {
  const page = { id, path: m.path, legal: !!m.legal, app: !!m.app };
  const body = rd(`pages/${id}.html`);
  for (const lang of Object.keys(LANGS)) {
    const t = m[lang] || m.en;
    const canonical = `${BASE}/${lang}/${m.path}`;
    const alternates = m.app ? '' : [...Object.keys(LANGS).map((l) => `<link rel="alternate" hreflang="${l}" href="${BASE}/${l}/${m.path}">`), `<link rel="alternate" hreflang="x-default" href="${BASE}/en/${m.path}">`].join('');
    let html = fill(layout, {
      ...common, lang, dir: LANGS[lang].dir, locale: LANGS[lang].locale, title: t.t, desc: t.d, canonical, alternates, page: id, jsonld: jsonld(lang, page),
      robots: m.app ? 'noindex,nofollow' : 'index,follow,max-image-preview:large', fx: asset('fx.js'),
      header: header(lang, page), footer: footer(lang), body: fill(body, { ...common, lang }),
    });
    html = html.replace(/\{\{lang\}\}/g, lang);
    if (lang === 'ar') html = translate(html, page);
    const file = path.join(out, lang, m.path, 'index.html');
    emit(file, Buffer.from(html.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ')));
  }
  if (!m.app) sitemap.push(m.path);
}

/* ---------- extra files ---------- */
const today = new Date().toISOString().slice(0, 10);
emit(path.join(out, 'sitemap.xml'), Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemap.flatMap((p) => Object.keys(LANGS).map((l) => `<url><loc>${BASE}/${l}/${p}</loc><lastmod>${today}</lastmod>${[...Object.keys(LANGS), 'x-default'].map((a) => `<xhtml:link rel="alternate" hreflang="${a}" href="${BASE}/${a === 'x-default' ? 'en' : a}/${p}"/>`).join('')}</url>`)).join('\n')}\n</urlset>\n`));
emit(path.join(out, 'robots.txt'), Buffer.from(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /en/app/\nDisallow: /ar/app/\n\nSitemap: ${BASE}/sitemap.xml\n`));
const exp = new Date(Date.now() + 365 * 864e5).toISOString();
emit(path.join(out, '.well-known', 'security.txt'), Buffer.from(`Contact: mailto:${conf.securityEmail}\nExpires: ${exp}\nPreferred-Languages: en, ar\nCanonical: ${BASE}/.well-known/security.txt\nPolicy: ${BASE}/en/security/\n`));
emit(path.join(out, '404.html'), Buffer.from(fill(layout, { ...common, lang: 'en', dir: 'ltr', locale: 'en_US', title: 'Page not found | Golden Zoom', desc: 'This page does not exist.', canonical: `${BASE}/en/`, alternates: '', page: 'notfound', jsonld: '', robots: 'noindex', fx: asset('fx.js'), header: header('en', { id: '', path: '' }), footer: footer('en'), body: '<section class="ctr"><h1 class="h3s">404</h1><p class="lead">This page could not be found.</p><a class="btn" href="/en/">Home</a></section>' }).replace(/>\s+</g, '><')));

const total = Object.keys(assetMap).length;
console.log(`built ${Object.keys(meta).length * 2} pages, ${total} assets -> ${out}`);
if (missing.size) { console.log(`\n${missing.size} text(s) without Arabic translation:`); for (const k of missing) console.log('  -', k); }
