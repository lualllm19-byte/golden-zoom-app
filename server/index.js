'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cfg = require('./config');
const { db, now, ready, kind, close } = require('./db');
const { HttpError } = require('./security');
const api = require('./api');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml', '.webmanifest']);
const CSP = ["default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'", "connect-src 'self'", "manifest-src 'self'",
  "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", "object-src 'none'", ...(cfg.prod ? ['upgrade-insecure-requests'] : [])].join('; ');
const SEC = {
  'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin', 'X-DNS-Prefetch-Control': 'off', 'X-Permitted-Cross-Domain-Policies': 'none',
  ...(cfg.prod ? { 'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload' } : {}),
};

const clientIp = (req) => {
  if (cfg.trustProxy) {
    const first = String(req.headers[cfg.ipHeader] || '').split(',')[0].trim();
    if (/^[0-9a-fA-F:.]{3,45}$/.test(first)) return first;
  }
  return req.socket.remoteAddress || '0.0.0.0';
};
const countryOf = (req) => { const c = String(req.headers[cfg.countryHeader] || '').toUpperCase(); return /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : null; };
const originOk = (req) => {
  const sfs = req.headers['sec-fetch-site'];
  if (sfs && sfs !== 'same-origin' && sfs !== 'none') return false;
  const o = req.headers.origin;
  if (!o) return true; // non-browser client: not a cross-site request
  let host; try { host = new URL(o).host; } catch { return false; }
  return host === new URL(cfg.baseUrl).host || (!cfg.trustProxy && host === req.headers.host);
};

function send(res, status, headers, body) {
  res.writeHead(status, { ...SEC, ...headers });
  res.end(body);
}
const sendJson = (res, status, obj, extra = {}) => send(res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }, obj === null ? undefined : JSON.stringify(obj));

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0, over = false;
    req.on('data', (d) => { size += d.length; if (size > limit) { over = true; chunks.length = 0; } else if (!over) chunks.push(d); });
    req.on('end', () => {
      if (over) return reject(new HttpError(413, 'too_large'));
      if (!size) return resolve({});
      const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (ct !== 'application/json') return reject(new HttpError(415, 'json_only'));
      try {
        const j = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('shape');
        resolve(j);
      } catch { reject(new HttpError(400, 'invalid_json')); }
    });
    req.on('error', reject);
  });
}

/* ---------- static files (pre-built pages, pre-compressed) ---------- */
const root = cfg.distDir + path.sep;
function serveFile(req, res, file, status = 200) {
  let st;
  try { st = fs.statSync(file); } catch { return false; }
  if (!st.isFile()) return false;
  const ext = path.extname(file).toLowerCase();
  const rel = file.slice(cfg.distDir.length);
  const h = { 'Content-Type': TYPES[ext] || 'application/octet-stream', Vary: 'Accept-Encoding' };
  h['Cache-Control'] = rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable'
    : ext === '.html' ? 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400' : 'public, max-age=3600';
  if (rel.startsWith('/app/') || rel.includes('/app/')) h['X-Robots-Tag'] = 'noindex, nofollow';
  const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  h.ETag = etag;
  let target = file;
  if (COMPRESSIBLE.has(ext)) {
    const ae = String(req.headers['accept-encoding'] || '');
    if (/\bbr\b/.test(ae) && fs.existsSync(`${file}.br`)) { target = `${file}.br`; h['Content-Encoding'] = 'br'; }
    else if (/\bgzip\b/.test(ae) && fs.existsSync(`${file}.gz`)) { target = `${file}.gz`; h['Content-Encoding'] = 'gzip'; }
  }
  if (status === 200 && req.headers['if-none-match'] === etag) { send(res, 304, h); return true; }
  const data = fs.readFileSync(target);
  h['Content-Length'] = data.length;
  send(res, status, h, req.method === 'HEAD' ? undefined : data);
  return true;
}
function serveStatic(req, res, pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return sendJson(res, 400, { error: 'bad_request' }); }
  if (p.includes('\0') || p.split('/').includes('..')) return sendJson(res, 400, { error: 'bad_request' });
  if (p === '/') {
    const ar = /^\s*ar\b/i.test(String(req.headers['accept-language'] || ''));
    return send(res, 302, { Location: ar ? '/ar/' : '/en/', Vary: 'Accept-Language', 'Cache-Control': 'private, max-age=0' });
  }
  const abs = path.normalize(path.join(cfg.distDir, p));
  if (!abs.startsWith(root)) return sendJson(res, 400, { error: 'bad_request' });
  if (path.extname(p) === '' && !p.endsWith('/') && fs.existsSync(abs) && fs.statSync(abs).isDirectory()) return send(res, 301, { Location: `${p}/` });
  const file = p.endsWith('/') ? path.join(abs, 'index.html') : abs;
  if (serveFile(req, res, file)) return;
  if (!serveFile(req, res, path.join(cfg.distDir, '404.html'), 404)) send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
}
async function serveMedia(req, res, name) {
  if (!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(name)) return sendJson(res, 404, { error: 'not_found' });
  const row = await db.prepare('SELECT body FROM media WHERE name=?').get(name);
  if (!row) return sendJson(res, 404, { error: 'not_found' });
  const data = Buffer.from(row.body);
  send(res, 200, { 'Content-Type': TYPES[path.extname(name)], 'Content-Length': data.length, 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; sandbox" }, req.method === 'HEAD' ? undefined : data);
}

/* ---------- request handler ---------- */
async function onRequest(req, res) {
  const t0 = Date.now();
  let status = 500, pathname = '/';
  try {
    const url = new URL(req.url, 'http://x');
    pathname = url.pathname;
    res.on('finish', () => { status = res.statusCode; });
    if (!['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'].includes(req.method)) return sendJson(res, 405, { error: 'method_not_allowed' }, { Allow: 'GET, HEAD, POST, PATCH, DELETE' });
    if (pathname === '/healthz') { await db.prepare('SELECT 1 AS ok').get(); return sendJson(res, 200, { ok: true, database: kind }); }
    if (pathname.startsWith('/api/')) {
      const c = { req, res, method: req.method, path: pathname.slice(4), query: url.searchParams, ip: clientIp(req), country: countryOf(req), cookies: [], status: 0, cache: null };
      c.readBody = async () => { c.body = await readBody(req, c.bodyLimit); };
      try {
        if (req.method !== 'GET' && req.method !== 'HEAD' && !originOk(req)) throw new HttpError(403, 'bad_origin');
        const out = await api.handle(c);
        const h = { 'Cache-Control': c.cache || 'no-store' };
        if (c.cookies.length) h['Set-Cookie'] = c.cookies;
        return sendJson(res, out.status, out.body, h);
      } catch (e) {
        if (e instanceof HttpError) {
          const h = {}; if (e.extra && e.extra.retry) h['Retry-After'] = String(e.extra.retry);
          if (c.cookies.length) h['Set-Cookie'] = c.cookies;
          return sendJson(res, e.status, { error: e.code, ...(e.extra || {}) }, h);
        }
        throw e;
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method_not_allowed' });
    if (pathname.startsWith('/media/')) return await serveMedia(req, res, pathname.slice(7));
    if (pathname.startsWith('/app/')) { const ar = /^\s*ar\b/i.test(String(req.headers['accept-language'] || '')); return send(res, 302, { Location: `/${ar ? 'ar' : 'en'}${pathname}${url.search}`, Vary: 'Accept-Language', 'Cache-Control': 'private, max-age=0' }); }
    return serveStatic(req, res, pathname);
  } catch (e) {
    const id = crypto.randomBytes(4).toString('hex');
    console.error(JSON.stringify({ level: 'error', id, msg: String(e && e.message), stack: String(e && e.stack).split('\n').slice(0, 6) }));
    if (!res.headersSent) sendJson(res, 500, { error: 'server_error', id });
  } finally {
    if (!pathname.startsWith('/healthz')) console.log(JSON.stringify({ t: new Date().toISOString(), m: req.method, p: pathname, s: res.statusCode || status, ms: Date.now() - t0 }));
  }
}

function createServer() {
  const s = http.createServer({ maxHeaderSize: 16 * 1024 }, onRequest);
  s.headersTimeout = 15000; s.requestTimeout = 30000; s.keepAliveTimeout = 5000; s.maxRequestsPerSocket = 1000;
  return s;
}

/* housekeeping: expired sessions/tokens, old analytics rows (data minimisation) */
async function sweep() {
  const t = now();
  await db.prepare('DELETE FROM sessions WHERE expires<?').run(t);
  await db.prepare('DELETE FROM tokens WHERE expires<?').run(t);
  await db.prepare('DELETE FROM audit WHERE ts<?').run(t - 365 * 86400);      // the Privacy Policy promises these limits
  await db.prepare('DELETE FROM leads WHERE created<?').run(t - 730 * 86400);
  await db.prepare('DELETE FROM events WHERE day<?').run(new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10));
}

async function start() {
  await ready;
  await require('./services').loadRates();
  await sweep();
  setInterval(() => sweep().catch((e) => console.error(JSON.stringify({ level: 'error', msg: 'cleanup failed', detail: e.message }))), 24 * 3600e3).unref();
  if (cfg.prod && kind === 'sqlite') console.warn(JSON.stringify({ level: 'warn', msg: 'DATABASE_URL is not set: accounts and orders are lost when this server restarts' }));
  const server = createServer();
  server.listen(cfg.port, cfg.host, () => console.log(JSON.stringify({ level: 'info', msg: 'listening', port: cfg.port, database: kind })));
  const stop = () => { server.close(async () => { try { await close(); } catch { /* closed */ } process.exit(0); }); setTimeout(() => process.exit(1), 8000).unref(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
if (require.main === module) start().catch((e) => { console.error(JSON.stringify({ level: 'fatal', msg: 'could not start', detail: e.message })); process.exit(1); });
module.exports = { createServer };
