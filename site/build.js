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
const BASE = (process.env.BASE_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:8080').replace(/\/+$/, '');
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
const add = (r, data) => {
  const ext = path.extname(r), name = `${r.slice(0, -ext.length)}.${crypto.createHash('sha256').update(data).digest('hex').slice(0, 10)}${ext}`;
  assetMap[r] = name;
  emit(path.join(out, 'assets', name), data);
};
const asset = (p) => { if (!assetMap[p]) throw new Error(`missing asset ${p}`); return `/assets/${assetMap[p]}`; };
const styles = [];
(function walk(dir, rel = '') {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name), r = rel ? `${rel}/${f.name}` : f.name;
    if (f.isDirectory()) walk(p, r);
    else if (f.name.endsWith('.css')) styles.push([r, p]); // last, because styles point at fingerprinted fonts
    else if (!f.name.startsWith('.')) add(r, fs.readFileSync(p));
  }
})(path.join(here, 'assets'));
for (const [r, p] of styles) add(r, Buffer.from(fs.readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\{asset:([^}]+)\}\}/g, (_, a) => asset(a)).replace(/\n+/g, '')));
// {{shot:name|alt|title|text}} -> example of our work that opens larger when pressed
const shot = (spec) => { const [name, alt, title, text] = spec.split('|'); return `<figure><a class="zoom" href="${asset(`img/${name}.jpg`)}">${picture(`${name}|(max-width:760px) 100vw, 33vw|${alt}`)}</a><figcaption><b>${title}</b>${text}</figcaption></figure>`; };
// {{pic:name|sizes|alt|first}} -> responsive picture from the real project photos
function picture(spec) {
  const [name, sizes, alt, first] = spec.split('|');
  const set = Object.keys(assetMap).map((k) => new RegExp(`^img/${name}-(\\d+)\\.webp$`).exec(k)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b).map((n) => `${asset(`img/${name}-${n}.webp`)} ${n}w`).join(', ');
  return `<picture><source type="image/webp" srcset="${set}" sizes="${sizes}"><img src="${asset(`img/${name}.jpg`)}" alt="${alt}" ${first ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></picture>`;
}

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
const NAV = [['services', 'services/', 'Services'], ['packages', 'packages/', 'Packages'], ['apply', 'apply/', 'Application help'], ['explore', 'explore/', 'Explore'], ['team', 'team/', 'Work with us']];
const SOCIAL = { tiktok: 'TikTok', facebook: 'Facebook', instagram: 'Instagram', x: 'X' }; // shown in the footer once the link is filled in site/config.json
const URLS = (lang, p) => `/${lang}/${p}`;

function header(lang, page) {
  const other = lang === 'en' ? 'ar' : 'en';
  return `<header class="top"><div class="bar"><a class="brand" href="${URLS(lang, '')}"><img src="${asset('img/mark.svg')}" alt="" width="42" height="42"><span>Golden<i>Zoom</i></span></a><button class="menu" type="button" aria-expanded="false">Menu</button>`
    + `<nav aria-label="Main">${NAV.map(([id, p, label]) => `<a href="${URLS(lang, p)}"${page.id === id ? ' class="on" aria-current="page"' : ''}>${label}</a>`).join('')}</nav>`
    + `<div class="side"><a href="/${other}/${page.path}" hreflang="${other}" lang="${other}">${other === 'ar' ? 'العربية' : 'English'}</a><a class="in" id="sin" href="${URLS(lang, 'app/login/')}">Sign in</a></div></div></header>`;
}
const footer = (lang) => `<footer class="foot"><div class="cols"><div><a class="brand" href="${URLS(lang, '')}"><img src="${asset('img/mark.svg')}" alt="" width="42" height="42"><span>Golden<i>Zoom</i></span></a></div><div>${NAV.map(([, p, label]) => `<a href="${URLS(lang, p)}">${label}</a>`).join('')}${Object.entries(SOCIAL).filter(([k]) => conf.social[k]).map(([k, label]) => `<a href="${conf.social[k]}" rel="noopener noreferrer me" target="_blank">${label}</a>`).join('')}</div>`
  + `<div><a href="${URLS(lang, 'terms/')}">Terms</a><a href="${URLS(lang, 'privacy/')}">Privacy</a><a href="${URLS(lang, 'cookies/')}">Cookies</a><a href="${URLS(lang, 'disclaimer/')}">Disclaimer</a><a href="${URLS(lang, 'security/')}">Security</a><button class="link" id="cks" type="button">Cookie settings</button></div></div><p class="fine">© 2026 Golden Zoom, South Sudan. All rights reserved.</p></footer>`;
const frame = (lang, page, body) => (page.bare ? body : `${header(lang, page)}<main id="main">${body}</main>${footer(lang)}`);

function jsonld(lang, page) {
  if (page.id !== 'home') return '';
  const d = { '@context': 'https://schema.org', '@type': 'ProfessionalService', name: 'Golden Zoom', url: `${BASE}/${lang}/`, logo: `${BASE}${asset('img/icon-180.png')}`, image: `${BASE}${asset('img/og.jpg')}`,
    description: meta.home[lang].d, areaServed: { '@type': 'Country', name: 'South Sudan' }, address: { '@type': 'PostalAddress', addressCountry: 'SS' }, availableLanguage: ['English', 'Arabic'],
    serviceType: ['Web development', 'Mobile app development', 'Brand design', 'Photography', 'University application assistance', 'IT support'], sameAs: Object.values(conf.social).filter(Boolean) };
  return `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`;
}

/* ---------- render pages ---------- */
const layout = rd('templates/layout.html');
const fill = (s, vars) => s.replace(/\{\{shot:([^}]+)\}\}/g, (_, p) => shot(p)).replace(/\{\{pic:([^}]+)\}\}/g, (_, p) => picture(p)).replace(/\{\{asset:([^}]+)\}\}/g, (_, p) => asset(p)).replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
const common = { base: BASE, legalName: conf.legalName, contactEmail: conf.contactEmail, privacyEmail: conf.privacyEmail, securityEmail: conf.securityEmail, jurisdiction: conf.jurisdiction, address: conf.address };
const sitemap = [];
for (const [id, m] of Object.entries(meta)) {
  const page = { id, path: m.path, legal: !!m.legal, app: !!m.app, bare: !!m.bare };
  const body = rd(`pages/${id}.html`);
  for (const lang of Object.keys(LANGS)) {
    const t = m[lang] || m.en;
    const canonical = `${BASE}/${lang}/${m.path}`;
    const alternates = m.app ? '' : [...Object.keys(LANGS).map((l) => `<link rel="alternate" hreflang="${l}" href="${BASE}/${l}/${m.path}">`), `<link rel="alternate" hreflang="x-default" href="${BASE}/en/${m.path}">`].join('');
    let html = fill(layout, {
      ...common, lang, dir: LANGS[lang].dir, locale: LANGS[lang].locale, title: t.t, desc: t.d, canonical, alternates, page: id, jsonld: jsonld(lang, page),
      robots: m.app ? 'noindex,nofollow' : 'index,follow,max-image-preview:large',
      frame: frame(lang, page, fill(body, { ...common, lang })), extra: page.bare ? `<script src="${asset('dash.js')}" defer></script>` : '',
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
emit(path.join(out, '404.html'), Buffer.from(fill(layout, { ...common, lang: 'en', dir: 'ltr', locale: 'en_US', title: 'Page not found | Golden Zoom', desc: 'This page does not exist.', canonical: `${BASE}/en/`, alternates: '', page: 'notfound', jsonld: '', robots: 'noindex', extra: '', frame: frame('en', { id: '', path: '' }, '<section class="sec"><h1>Page not found</h1><p class="lead">The address may be wrong, or the page was moved.</p><p><a class="btn" href="/en/">Go to the home page</a></p></section>') }).replace(/>\s+</g, '><')));

const total = Object.keys(assetMap).length;
console.log(`built ${Object.keys(meta).length * 2} pages, ${total} assets -> ${out}`);
if (missing.size) { console.log(`\n${missing.size} text(s) without Arabic translation:`); for (const k of missing) console.log('  -', k); }
