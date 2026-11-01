'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cfg = require('./config');
const { db, now, tx } = require('./db');
const S = require('./security');
const { HttpError, v, limiters } = S;
const { sendMail, mailEnabled, quote } = require('./services');

const STAFF = new Set(['employee', 'admin', 'master']);
const ADMINS = new Set(['admin', 'master']);
const COOKIE = cfg.cookieSecure ? '__Host-gz' : 'gz';
const SERVICES = ['logo_start', 'brand_social', 'full_site', 'social_design', 'menus_flyers', 'website', 'online_store', 'mobile_app', 'dashboard', 'photography', 'event_coverage', 'university', 'lottery', 'other'];
const PRICE_KEY = { logo_start: 'logo', brand_social: 'brand', full_site: 'full', university: 'univ', lottery: 'lottery' };
const ORDER_STATUS = ['new', 'in_progress', 'draft_sent', 'submitted', 'in_review', 'delayed', 'delivered', 'cancelled'];
const DEFAULTS = { fx: 1, chat: 1, prices: { logo: { amt: 350, cur: 'SAR' }, brand: { amt: 700, cur: 'SAR' }, full: { amt: 1200, cur: 'SAR' }, lottery: { amt: 5, cur: 'USD' }, univ: { amt: 30, cur: 'USD' } } };

/* ---------- helpers ---------- */
const ttl = (role) => (STAFF.has(role) ? { idle: 1800, abs: 12 * 3600 } : { idle: 7 * 86400, abs: 30 * 86400 });
const cookieStr = (val, maxAge) => `${COOKIE}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cfg.cookieSecure ? '; Secure' : ''}`;
const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((p) => { const i = p.indexOf('='); return i < 0 ? ['', ''] : [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
const pubUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, country: u.country, phone: u.phone, totp_on: !!u.totp_on, needs2fa: ADMINS.has(u.role) && !u.totp_on });
const settings = () => {
  const out = structuredClone(DEFAULTS);
  for (const r of db.prepare('SELECT k, v FROM settings').all()) { try { out[r.k] = JSON.parse(r.v); } catch { /* ignore */ } }
  return out;
};
const putSetting = (k, val) => db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(val));
const audit = (c, action, target, detail) => db.prepare('INSERT INTO audit(ts,actor,action,target,ip,detail) VALUES(?,?,?,?,?,?)')
  .run(now(), c.user ? `u${c.user.id}:${c.user.role}` : 'anon', action, target == null ? null : String(target), S.ipHash(c.ip), detail ? String(detail).slice(0, 300) : null);
const rl = (name, key) => { const r = limiters[name].hit(key); if (!r.ok) throw new HttpError(429, 'rate_limited', { retry: r.retry }); };
const needAuth = (c) => { if (!c.user) throw new HttpError(401, 'auth_required'); };
const needStaff = (c, adminOnly) => {
  needAuth(c);
  if (!(adminOnly ? ADMINS : STAFF).has(c.user.role)) throw new HttpError(403, 'forbidden');
  if (ADMINS.has(c.user.role) && !c.user.totp_on) throw new HttpError(403, '2fa_required');
};
const needMaster = (c) => { needStaff(c, true); if (c.user.role !== 'master') throw new HttpError(403, 'forbidden'); };
const idParam = (c) => { const n = Number(c.params.id); if (!Number.isInteger(n) || n < 1) throw new HttpError(404, 'not_found'); return n; };
const page = (c) => Math.min(Math.max(parseInt(c.query.get('page') || '1', 10) || 1, 1), 500);

/* ---------- sessions ---------- */
function loadSession(c) {
  const tok = parseCookies(c.req.headers.cookie)[COOKIE];
  if (!tok || tok.length > 80) return;
  const r = db.prepare('SELECT s.id sid, s.csrf, s.last_seen, s.expires, u.id, u.email, u.name, u.role, u.status, u.phone, u.country, u.totp_on FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?').get(S.sha256(tok));
  if (!r) return;
  const t = now();
  if (r.expires < t || t - r.last_seen > ttl(r.role).idle || r.status !== 'active') { db.prepare('DELETE FROM sessions WHERE id=?').run(r.sid); return; }
  if (t - r.last_seen > 60) db.prepare('UPDATE sessions SET last_seen=? WHERE id=?').run(t, r.sid);
  c.session = { id: r.sid, csrf: r.csrf };
  c.user = { id: r.id, email: r.email, name: r.name, role: r.role, status: r.status, phone: r.phone, country: r.country, totp_on: r.totp_on };
}
function startSession(c, u) {
  const tok = S.newToken(), csrf = S.newToken(), t = now(), L = ttl(u.role);
  db.prepare('DELETE FROM sessions WHERE user_id=? AND expires<?').run(u.id, t);
  const n = db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=?').get(u.id).c;
  if (n >= 10) db.prepare('DELETE FROM sessions WHERE id IN (SELECT id FROM sessions WHERE user_id=? ORDER BY last_seen LIMIT ?)').run(u.id, n - 9);
  db.prepare('INSERT INTO sessions(id,user_id,csrf,created,last_seen,expires) VALUES(?,?,?,?,?,?)').run(S.sha256(tok), u.id, csrf, t, t, t + L.abs);
  c.cookies.push(cookieStr(tok, L.abs));
  return csrf;
}

/* ---------- email flows ---------- */
async function mailToken(uid, email, kind, hours, subject, body, pathName) {
  if (!limiters.mail.hit(`${kind}:${email}`).ok) return;
  const tok = S.newToken();
  db.prepare('DELETE FROM tokens WHERE user_id=? AND kind=?').run(uid, kind);
  db.prepare('INSERT INTO tokens(hash,user_id,kind,expires) VALUES(?,?,?,?)').run(S.sha256(tok), uid, kind, now() + hours * 3600);
  await sendMail({ to: email, subject, text: `${body}\n\n${cfg.baseUrl}${pathName}?t=${tok}\n\nIf you did not expect this message, ignore it.\nGolden Zoom` });
}
const takeToken = (tok, kind) => {
  if (typeof tok !== 'string' || tok.length < 20 || tok.length > 80) throw new HttpError(400, 'invalid_token');
  const r = db.prepare('SELECT user_id, expires FROM tokens WHERE hash=? AND kind=?').get(S.sha256(tok), kind);
  db.prepare('DELETE FROM tokens WHERE hash=?').run(S.sha256(tok));
  if (!r || r.expires < now()) throw new HttpError(400, 'invalid_token');
  return r.user_id;
};

/* ---------- images ---------- */
function saveImage(dataUrl) {
  const m = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) throw new HttpError(400, 'invalid_image');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 100 || buf.length > 1.5 * 1024 * 1024) throw new HttpError(413, 'image_too_large');
  let ext = null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ext = 'jpg';
  else if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = 'png';
  else if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') ext = 'webp';
  if (!ext) throw new HttpError(400, 'invalid_image');
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(cfg.dataDir, 'uploads', name), buf, { flag: 'wx', mode: 0o600 });
  return name;
}
const dropImage = (name) => { if (name && /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(name)) fs.rm(path.join(cfg.dataDir, 'uploads', name), () => {}); };

/* ---------- routes ---------- */
const routes = [];
const route = (method, pattern, handler, opts = {}) => {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ method, re, keys, handler, ...opts });
};

route('GET', '/settings', () => { const s = settings(); return { fx: !!s.fx, chat: !!s.chat, prices: s.prices }; });
route('GET', '/pricing', (c) => {
  const want = c.query.get('cur');
  if (want && !/^[A-Z]{3}$/.test(want)) throw new HttpError(400, 'invalid_currency');
  c.noStore = false; c.cache = 'private, max-age=300';
  return quote(c.country, want || null);
});

/* auth */
route('POST', '/auth/register', async (c) => {
  rl('auth', c.ip);
  const b = c.body;
  const kind = v.oneOf(b.kind || 'client', 'kind', ['client', 'developer', 'employee']);
  const name = v.str(b.name, 'name', 2, 80), email = v.email(b.email);
  S.checkPassword(b.password, email);
  if (!mailEnabled()) throw new HttpError(503, 'mail_not_configured');
  const phone = v.phone(b.phone), country = v.cc(b.country);
  const pw = await S.hashPassword(b.password); // same cost whether or not the email exists
  const exists = db.prepare('SELECT id FROM users WHERE email=?').get(email);
  if (!exists) {
    const r = db.prepare('INSERT INTO users(email,name,phone,country,pw,role,status,created) VALUES(?,?,?,?,?,?,?,?)')
      .run(email, name, phone, country, pw, kind, kind === 'employee' ? 'pending' : 'active', now());
    await mailToken(Number(r.lastInsertRowid), email, 'verify', 24, 'Confirm your email', `Hello ${name},\nconfirm your email to activate your Golden Zoom account.`, '/app/verify/');
  }
  return { ok: true }; // identical answer either way: no account discovery
});
route('POST', '/auth/verify', (c) => {
  rl('auth', c.ip);
  const uid = takeToken(c.body.token, 'verify');
  db.prepare('UPDATE users SET email_ok=1 WHERE id=?').run(uid);
  return { ok: true };
});
route('POST', '/auth/login', async (c) => {
  rl('auth', c.ip);
  const email = v.email(c.body.email);
  rl('login', S.hmac(email));
  const password = typeof c.body.password === 'string' ? c.body.password.slice(0, 200) : '';
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!u) { await S.dummyVerify(password); throw new HttpError(401, 'invalid_credentials'); }
  if (u.locked_until > now()) throw new HttpError(429, 'locked', { retry: u.locked_until - now() });
  const fail = () => {
    const f = u.fails + 1;
    db.prepare('UPDATE users SET fails=?, locked_until=? WHERE id=?').run(f, f % 5 === 0 ? now() + Math.min(900 * 2 ** (f / 5 - 1), 86400) : 0, u.id);
    audit(c, 'login_failed', u.id);
    throw new HttpError(401, 'invalid_credentials');
  };
  if (!(await S.verifyPassword(password, u.pw))) fail();
  if (!u.email_ok) throw new HttpError(403, 'email_not_verified');
  if (u.status !== 'active') throw new HttpError(403, u.status === 'pending' ? 'account_pending' : 'account_suspended');
  if (u.totp_on) {
    const code = typeof c.body.code === 'string' ? c.body.code.replace(/\s/g, '') : '';
    if (!code) throw new HttpError(401, 'code_required');
    const step = S.totpVerify(u.totp_secret, code, u.totp_last);
    if (step) db.prepare('UPDATE users SET totp_last=? WHERE id=?').run(step, u.id);
    else if (/^[a-f0-9]{10}$/.test(code) && db.prepare('DELETE FROM recovery WHERE user_id=? AND code=?').run(u.id, S.sha256(code)).changes) audit(c, 'recovery_code_used', u.id);
    else fail();
  }
  db.prepare('UPDATE users SET fails=0, locked_until=0, last_login=? WHERE id=?').run(now(), u.id);
  const csrf = startSession(c, u); // new session id on every login (no fixation)
  c.user = u; audit(c, 'login', u.id);
  return { user: pubUser(u), csrf };
});
route('POST', '/auth/logout', (c) => {
  if (c.session) db.prepare('DELETE FROM sessions WHERE id=?').run(c.session.id);
  c.cookies.push(cookieStr('', 0));
  return { ok: true };
}, { noCsrf: true });
route('POST', '/auth/forgot', async (c) => {
  rl('auth', c.ip);
  const email = v.email(c.body.email);
  const u = db.prepare("SELECT id, name FROM users WHERE email=? AND status='active'").get(email);
  if (u) await mailToken(u.id, email, 'reset', 1, 'Reset your password', `Hello ${u.name},\nuse this link to choose a new password.`, '/app/reset/');
  return { ok: true };
});
route('POST', '/auth/reset', async (c) => {
  rl('auth', c.ip);
  const uid = takeToken(c.body.token, 'reset');
  const u = db.prepare('SELECT email FROM users WHERE id=?').get(uid);
  S.checkPassword(c.body.password, u.email);
  db.prepare('UPDATE users SET pw=?, fails=0, locked_until=0, email_ok=1 WHERE id=?').run(await S.hashPassword(c.body.password), uid);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(uid);
  audit(c, 'password_reset', uid);
  return { ok: true };
});

/* me */
route('GET', '/me', (c) => { c.cache = 'no-store'; return c.user ? { user: pubUser(c.user), csrf: c.session.csrf } : { user: null }; });
route('POST', '/me/password', async (c) => {
  needAuth(c); rl('login', `pw${c.user.id}`);
  const row = db.prepare('SELECT pw FROM users WHERE id=?').get(c.user.id);
  if (!(await S.verifyPassword(String(c.body.current || ''), row.pw))) throw new HttpError(401, 'invalid_credentials');
  S.checkPassword(c.body.next, c.user.email);
  db.prepare('UPDATE users SET pw=? WHERE id=?').run(await S.hashPassword(c.body.next), c.user.id);
  db.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').run(c.user.id, c.session.id);
  audit(c, 'password_changed', c.user.id);
  return { ok: true };
});
route('POST', '/me/2fa/setup', (c) => {
  needAuth(c);
  if (c.user.totp_on) throw new HttpError(409, 'already_enabled');
  const secret = S.totpSecret();
  db.prepare('UPDATE users SET totp_secret=? WHERE id=?').run(secret, c.user.id);
  return { secret, uri: S.totpUri(secret, c.user.email) };
});
route('POST', '/me/2fa/enable', (c) => {
  needAuth(c); rl('login', `2fa${c.user.id}`);
  const u = db.prepare('SELECT totp_secret, totp_on FROM users WHERE id=?').get(c.user.id);
  if (u.totp_on || !u.totp_secret) throw new HttpError(409, 'not_pending');
  const step = S.totpVerify(u.totp_secret, String(c.body.code || ''), 0);
  if (!step) throw new HttpError(400, 'invalid_code');
  const codes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex'));
  tx(() => {
    db.prepare('UPDATE users SET totp_on=1, totp_last=? WHERE id=?').run(step, c.user.id);
    db.prepare('DELETE FROM recovery WHERE user_id=?').run(c.user.id);
    for (const x of codes) db.prepare('INSERT INTO recovery(user_id,code) VALUES(?,?)').run(c.user.id, S.sha256(x));
  });
  audit(c, '2fa_enabled', c.user.id);
  return { recovery: codes };
});
route('GET', '/me/export', (c) => {
  needAuth(c);
  c.cache = 'no-store';
  const id = c.user.id;
  return {
    exported: new Date().toISOString(), profile: pubUser(c.user),
    orders: db.prepare('SELECT ref, service, brief, status, created FROM orders WHERE user_id=?').all(id),
    posts: db.prepare('SELECT title, cat, descr, status, created FROM posts WHERE user_id=?').all(id),
    reviews: db.prepare('SELECT rating, body, status, created FROM reviews WHERE user_id=?').all(id),
  };
});
route('DELETE', '/me', async (c) => {
  needAuth(c);
  if (ADMINS.has(c.user.role)) throw new HttpError(403, 'forbidden');
  const row = db.prepare('SELECT pw FROM users WHERE id=?').get(c.user.id);
  if (!(await S.verifyPassword(String(c.body.password || ''), row.pw))) throw new HttpError(401, 'invalid_credentials');
  for (const p of db.prepare('SELECT img FROM posts WHERE user_id=?').all(c.user.id)) dropImage(p.img);
  audit(c, 'account_deleted', c.user.id);
  db.prepare('DELETE FROM users WHERE id=?').run(c.user.id); // orders are kept without the link (accounting records)
  c.cookies.push(cookieStr('', 0));
  return { ok: true };
});

/* orders */
route('GET', '/orders', (c) => {
  needAuth(c); c.cache = 'no-store';
  if (STAFF.has(c.user.role)) {
    if (ADMINS.has(c.user.role) && !c.user.totp_on) throw new HttpError(403, '2fa_required');
    return { orders: db.prepare('SELECT o.id, o.ref, o.service, o.status, o.amount_usd, o.country, o.created, u.name client FROM orders o LEFT JOIN users u ON u.id=o.user_id ORDER BY o.id DESC LIMIT 200').all() };
  }
  return { orders: db.prepare('SELECT id, ref, service, status, created FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 100').all(c.user.id) };
});
route('POST', '/orders', (c) => {
  needAuth(c); rl('write', c.ip);
  const service = v.oneOf(c.body.service, 'service', SERVICES);
  const brief = v.str(c.body.brief, 'brief', 0, 2000, { allowEmpty: true });
  const utm = v.str(c.body.utm, 'utm', 0, 200, { allowEmpty: true });
  const key = PRICE_KEY[service], p = key && settings().prices[key];
  const usd = p ? Math.round((p.cur === 'USD' ? p.amt : p.amt / quote(null).sar) * 100) / 100 : null;
  const out = tx(() => {
    const next = db.prepare('SELECT COALESCE(MAX(id),0)+1 n FROM orders').get().n, ref = `GZ-${1000 + next}`, t = now();
    db.prepare('INSERT INTO orders(id,ref,user_id,service,brief,country,amount_usd,utm,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?)').run(next, ref, c.user.id, service, brief, c.user.country, usd, utm, t, t);
    return { id: next, ref };
  });
  c.status = 201;
  return out;
});
route('PATCH', '/orders/:id', (c) => {
  needStaff(c);
  const id = idParam(c), o = db.prepare('SELECT id FROM orders WHERE id=?').get(id);
  if (!o) throw new HttpError(404, 'not_found');
  if (c.body.status !== undefined) db.prepare('UPDATE orders SET status=?, updated=? WHERE id=?').run(v.oneOf(c.body.status, 'status', ORDER_STATUS), now(), id);
  if (c.body.amount_usd !== undefined) {
    if (c.user.role === 'employee') throw new HttpError(403, 'forbidden');
    const a = c.body.amount_usd;
    if (a !== null && (typeof a !== 'number' || !(a >= 0) || a > 1e6)) throw new HttpError(400, 'invalid_amount');
    db.prepare('UPDATE orders SET amount_usd=?, updated=? WHERE id=?').run(a, now(), id);
  }
  audit(c, 'order_updated', id, JSON.stringify({ s: c.body.status }));
  return { ok: true };
});
route('DELETE', '/orders/:id', (c) => {
  needMaster(c);
  const r = db.prepare('DELETE FROM orders WHERE id=?').run(idParam(c));
  if (!r.changes) throw new HttpError(404, 'not_found');
  audit(c, 'order_deleted', c.params.id);
  return { ok: true };
});

/* explore posts */
const CATS = ['dev', 'it', 'photo', 'eng'];
route('GET', '/posts', (c) => {
  const cat = c.query.get('cat');
  if (cat && !CATS.includes(cat)) throw new HttpError(400, 'invalid_cat');
  c.cache = 'public, max-age=60';
  const rows = db.prepare(`SELECT id, title, author, cat, descr, img, rsum, rn FROM posts WHERE status='live' ${cat ? 'AND cat=?' : ''} ORDER BY id DESC LIMIT 60`).all(...(cat ? [cat] : []));
  return { posts: rows.map((r) => ({ id: r.id, title: r.title, author: r.author, cat: r.cat, descr: r.descr, img: r.img ? `/media/${r.img}` : null, rating: r.rn ? Math.round((r.rsum / r.rn) * 10) / 10 : 0, n: r.rn })) };
});
route('POST', '/posts', (c) => {
  needAuth(c); rl('write', c.ip);
  if (c.user.role === 'client') throw new HttpError(403, 'forbidden');
  const title = v.str(c.body.title, 'title', 3, 100), cat = v.oneOf(c.body.cat, 'cat', CATS), descr = v.str(c.body.descr, 'descr', 0, 600, { allowEmpty: true });
  const img = c.body.img ? saveImage(c.body.img) : null;
  const live = STAFF.has(c.user.role);
  const r = db.prepare('INSERT INTO posts(user_id,title,author,cat,descr,img,status,created) VALUES(?,?,?,?,?,?,?,?)').run(c.user.id, title, c.user.name, cat, descr, img, live ? 'live' : 'pending', now());
  c.status = 201;
  return { id: Number(r.lastInsertRowid), status: live ? 'live' : 'pending' };
}, { bodyLimit: 2.4 * 1024 * 1024 });
route('POST', '/posts/:id/rate', (c) => {
  needAuth(c); rl('write', c.ip);
  const id = idParam(c), val = v.int(c.body.v, 'rating', 1, 5);
  const p = db.prepare("SELECT user_id FROM posts WHERE id=? AND status='live'").get(id);
  if (!p) throw new HttpError(404, 'not_found');
  if (p.user_id === c.user.id) throw new HttpError(403, 'own_post');
  tx(() => {
    if (db.prepare('INSERT OR IGNORE INTO post_ratings(post_id,user_id,v) VALUES(?,?,?)').run(id, c.user.id, val).changes === 0) throw new HttpError(409, 'already_rated');
    db.prepare('UPDATE posts SET rsum=rsum+?, rn=rn+1 WHERE id=?').run(val, id);
  });
  return { ok: true };
});

/* site reviews */
route('GET', '/reviews', (c) => {
  c.cache = 'public, max-age=60';
  return { reviews: db.prepare("SELECT author, rating, body FROM reviews WHERE status='live' ORDER BY id DESC LIMIT 20").all() };
});
route('POST', '/reviews', (c) => {
  needAuth(c); rl('write', c.ip);
  const rating = v.int(c.body.rating, 'rating', 1, 5), body = v.str(c.body.body, 'body', 0, 600, { allowEmpty: true });
  if (db.prepare('SELECT 1 FROM reviews WHERE user_id=? AND created>?').get(c.user.id, now() - 86400)) throw new HttpError(429, 'rate_limited');
  db.prepare('INSERT INTO reviews(user_id,author,rating,body,created) VALUES(?,?,?,?,?)').run(c.user.id, c.user.name.split(' ')[0], rating, body, now());
  c.status = 201;
  return { ok: true };
});

/* leads (public form) */
route('POST', '/leads', (c) => {
  rl('lead', c.ip);
  if (c.body.website) return { ok: true }; // honeypot field: real people leave it empty
  const type = v.oneOf(c.body.type, 'type', ['project', 'join', 'contact']);
  db.prepare('INSERT INTO leads(type,name,email,phone,country,service,msg,utm,created) VALUES(?,?,?,?,?,?,?,?,?)').run(
    type, v.str(c.body.name, 'name', 2, 80), v.email(c.body.email), v.phone(c.body.phone), v.cc(c.body.country),
    v.str(c.body.service, 'service', 0, 60, { allowEmpty: true }), v.str(c.body.msg, 'msg', 0, 2000, { allowEmpty: true }), v.str(c.body.utm, 'utm', 0, 200, { allowEmpty: true }), now());
  c.status = 201;
  return { ok: true };
});

/* analytics (first-party, consent-gated on the client, no raw IP, no cookies) */
route('POST', '/e', (c) => {
  rl('ev', c.ip);
  const p = v.str(c.body.p, 'path', 1, 200);
  if (!/^\/[A-Za-z0-9\-._~/]*$/.test(p)) throw new HttpError(400, 'invalid_path');
  let ref = '';
  try { if (c.body.r) ref = new URL(String(c.body.r).slice(0, 300)).hostname.slice(0, 80); } catch { ref = ''; }
  if (ref && ref === new URL(cfg.baseUrl).hostname) ref = '';
  const lang = c.body.l === 'ar' ? 'ar' : 'en';
  db.prepare('INSERT INTO events(day,path,ref,country,lang,vid) VALUES(?,?,?,?,?,?)').run(S.day(), p, ref, c.country || 'ZZ', lang, S.ipHash(c.ip, c.req.headers['user-agent'] || ''));
  c.status = 204;
  return null;
});

/* admin: users */
const userRow = (id) => db.prepare('SELECT id, name, email, role, status, created FROM users WHERE id=?').get(id);
route('GET', '/admin/users', (c) => { needStaff(c, true); c.cache = 'no-store'; return { users: db.prepare('SELECT id, name, email, role, status, created FROM users ORDER BY id DESC LIMIT 300').all() }; });
route('POST', '/admin/users', async (c) => {
  needStaff(c, true);
  const name = v.str(c.body.name, 'name', 2, 80), email = v.email(c.body.email), kind = v.oneOf(c.body.kind || 'employee', 'kind', ['employee', 'developer']);
  if (!mailEnabled()) throw new HttpError(503, 'mail_not_configured');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw new HttpError(409, 'exists');
  const master = c.user.role === 'master';
  const r = db.prepare('INSERT INTO users(email,name,pw,role,status,email_ok,created) VALUES(?,?,?,?,?,1,?)')
    .run(email, name, await S.hashPassword(S.newToken(24)), kind, master ? 'active' : 'pending', now());
  const id = Number(r.lastInsertRowid);
  if (master) await mailToken(id, email, 'reset', 72, 'Welcome to Golden Zoom', `Hello ${name},\nyour account is ready. Choose your password with this link.`, '/app/reset/');
  audit(c, 'user_created', id, `${kind}/${master ? 'active' : 'pending'}`);
  c.status = 201;
  return { user: userRow(id) };
});
route('PATCH', '/admin/users/:id', async (c) => {
  needStaff(c, true);
  const id = idParam(c), t = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!t) throw new HttpError(404, 'not_found');
  const master = c.user.role === 'master', action = v.oneOf(c.body.action, 'action', ['approve', 'upgrade', 'suspend', 'activate']);
  if (id === c.user.id) throw new HttpError(403, 'forbidden');
  if (t.role === 'master') throw new HttpError(403, 'forbidden');
  if (action === 'approve') {
    if (!master) throw new HttpError(403, 'forbidden');
    if (t.status !== 'pending') throw new HttpError(409, 'not_pending');
    db.prepare("UPDATE users SET status='active' WHERE id=?").run(id);
    if (t.pw && !t.last_login) await mailToken(id, t.email, 'reset', 72, 'Your Golden Zoom account is approved', `Hello ${t.name},\nyour account was approved. Choose your password with this link.`, '/app/reset/');
  } else if (action === 'upgrade') {
    if (t.role === 'client' || t.role === 'developer') db.prepare('UPDATE users SET role=?, status=? WHERE id=?').run('employee', master ? 'active' : 'pending', id);
    else if (t.role === 'employee' && master) db.prepare("UPDATE users SET role='admin' WHERE id=?").run(id);
    else throw new HttpError(403, 'forbidden');
  } else {
    if (ADMINS.has(t.role) && !master) throw new HttpError(403, 'forbidden');
    db.prepare('UPDATE users SET status=? WHERE id=?').run(action === 'suspend' ? 'suspended' : 'active', id);
    if (action === 'suspend') db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
  }
  audit(c, `user_${action}`, id);
  return { user: userRow(id) };
});
route('DELETE', '/admin/users/:id', (c) => {
  needMaster(c);
  const id = idParam(c), t = db.prepare('SELECT role FROM users WHERE id=?').get(id);
  if (!t) throw new HttpError(404, 'not_found');
  if (id === c.user.id || t.role === 'master') throw new HttpError(403, 'forbidden');
  for (const p of db.prepare('SELECT img FROM posts WHERE user_id=?').all(id)) dropImage(p.img);
  db.prepare('DELETE FROM users WHERE id=?').run(id);
  audit(c, 'user_deleted', id);
  return { ok: true };
});

/* admin: content, leads, settings, audit, stats */
route('GET', '/admin/posts', (c) => { needStaff(c, true); c.cache = 'no-store'; return { posts: db.prepare('SELECT id, title, author, cat, status, img FROM posts ORDER BY id DESC LIMIT 200').all().map((p) => ({ ...p, img: p.img ? `/media/${p.img}` : null })) }; });
route('PATCH', '/admin/posts/:id', (c) => {
  needStaff(c, true);
  const id = idParam(c), a = v.oneOf(c.body.action, 'action', ['approve', 'hide']);
  if (!db.prepare('UPDATE posts SET status=? WHERE id=?').run(a === 'approve' ? 'live' : 'pending', id).changes) throw new HttpError(404, 'not_found');
  audit(c, `post_${a}`, id);
  return { ok: true };
});
route('DELETE', '/admin/posts/:id', (c) => {
  needStaff(c, true);
  const id = idParam(c), p = db.prepare('SELECT img FROM posts WHERE id=?').get(id);
  if (!p) throw new HttpError(404, 'not_found');
  dropImage(p.img); db.prepare('DELETE FROM posts WHERE id=?').run(id); audit(c, 'post_deleted', id);
  return { ok: true };
});
route('GET', '/admin/reviews', (c) => { needStaff(c, true); c.cache = 'no-store'; return { reviews: db.prepare('SELECT id, author, rating, body, status FROM reviews ORDER BY id DESC LIMIT 100').all() }; });
route('PATCH', '/admin/reviews/:id', (c) => {
  needStaff(c, true);
  const a = v.oneOf(c.body.action, 'action', ['approve', 'hide']);
  if (!db.prepare('UPDATE reviews SET status=? WHERE id=?').run(a === 'approve' ? 'live' : 'pending', idParam(c)).changes) throw new HttpError(404, 'not_found');
  audit(c, `review_${a}`, c.params.id);
  return { ok: true };
});
route('GET', '/admin/leads', (c) => { needStaff(c, true); c.cache = 'no-store'; return { leads: db.prepare('SELECT id, type, name, email, phone, country, service, msg, status, created FROM leads ORDER BY id DESC LIMIT 200').all() }; });
route('PATCH', '/admin/leads/:id', (c) => {
  needStaff(c, true);
  if (!db.prepare('UPDATE leads SET status=? WHERE id=?').run(v.oneOf(c.body.status, 'status', ['new', 'contacted', 'closed']), idParam(c)).changes) throw new HttpError(404, 'not_found');
  return { ok: true };
});
route('PATCH', '/admin/settings', (c) => {
  needStaff(c, true);
  const b = c.body;
  for (const k of ['fx', 'chat']) if (b[k] !== undefined) { if (typeof b[k] !== 'boolean') throw new HttpError(400, `invalid_${k}`); putSetting(k, b[k] ? 1 : 0); }
  if (b.prices !== undefined) {
    if (c.user.role !== 'master') throw new HttpError(403, 'forbidden');
    const cur = settings().prices;
    for (const [k, p] of Object.entries(b.prices)) {
      if (!cur[k] || typeof p !== 'object' || p === null) throw new HttpError(400, 'invalid_prices');
      if (typeof p.amt !== 'number' || !(p.amt >= 0) || p.amt > 100000 || !['USD', 'SAR'].includes(p.cur)) throw new HttpError(400, 'invalid_prices');
      cur[k] = { amt: p.amt, cur: p.cur };
    }
    putSetting('prices', cur);
  }
  audit(c, 'settings_changed', null, JSON.stringify(Object.keys(b)));
  const s = settings();
  return { fx: !!s.fx, chat: !!s.chat, prices: s.prices };
});
route('GET', '/admin/audit', (c) => { needMaster(c); c.cache = 'no-store'; return { audit: db.prepare('SELECT ts, actor, action, target, detail FROM audit ORDER BY id DESC LIMIT 200').all() }; });
route('GET', '/admin/stats', (c) => {
  needStaff(c, true); c.cache = 'no-store';
  const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const since = d(30), t30 = now() - 30 * 86400, week = now() - 7 * 86400;
  const q = (sql, ...p) => db.prepare(sql).all(...p);
  const out = {
    visits: q('SELECT day, COUNT(*) n, COUNT(DISTINCT vid) u FROM events WHERE day>=? GROUP BY day ORDER BY day', d(13)),
    pages: q('SELECT path, COUNT(*) n FROM events WHERE day>=? GROUP BY path ORDER BY n DESC LIMIT 8', since),
    countries: q("SELECT country, COUNT(*) n FROM events WHERE day>=? GROUP BY country ORDER BY n DESC LIMIT 8", since),
    referrers: q("SELECT ref, COUNT(*) n FROM events WHERE day>=? AND ref<>'' GROUP BY ref ORDER BY n DESC LIMIT 8", since),
    languages: q('SELECT lang, COUNT(*) n FROM events WHERE day>=? GROUP BY lang', since),
    ordersByStatus: q('SELECT status, COUNT(*) n FROM orders GROUP BY status'),
    ordersWeek: q("SELECT strftime('%Y-%m-%d', created, 'unixepoch') day, COUNT(*) n FROM orders WHERE created>=? GROUP BY day ORDER BY day", week),
    delayed: q("SELECT ref, service, CAST((?-updated)/86400 AS INTEGER) days FROM orders WHERE status='delayed' ORDER BY updated LIMIT 10", now()),
    byService: q('SELECT service, COUNT(*) n FROM orders WHERE created>=? GROUP BY service ORDER BY n DESC LIMIT 6', t30),
    newClients: db.prepare("SELECT COUNT(*) n FROM users WHERE role='client' AND created>=?").get(t30).n,
    leads: db.prepare('SELECT COUNT(*) n FROM leads WHERE created>=?').get(t30).n,
    team: q("SELECT u.name, u.role, COUNT(p.id) posts, CASE WHEN SUM(p.rn)>0 THEN ROUND(SUM(p.rsum)*1.0/SUM(p.rn),1) ELSE 0 END rating FROM users u LEFT JOIN posts p ON p.user_id=u.id AND p.status='live' WHERE u.role IN ('developer','employee') AND u.status='active' GROUP BY u.id ORDER BY posts DESC LIMIT 10"),
  };
  if (c.user.role === 'master') out.revenue30 = db.prepare("SELECT COALESCE(SUM(amount_usd),0) s FROM orders WHERE status='delivered' AND updated>=?").get(t30).s;
  return out;
});

/* ---------- dispatcher ---------- */
async function handle(c) {
  rl('api', c.ip);
  loadSession(c);
  const m = c.method === 'HEAD' ? 'GET' : c.method;
  let hit = null;
  for (const r of routes) {
    if (r.method !== m) continue;
    const x = r.re.exec(c.path);
    if (x) { hit = { r, x }; break; }
  }
  if (!hit) throw new HttpError(404, 'not_found');
  c.params = Object.fromEntries(hit.r.keys.map((k, i) => [k, decodeURIComponent(hit.x[i + 1])]));
  c.bodyLimit = hit.r.bodyLimit || 32 * 1024;
  if (m !== 'GET') {
    if (c.user && !hit.r.noCsrf && !S.same(c.req.headers['x-csrf-token'] || '', c.session.csrf)) throw new HttpError(403, 'csrf');
    await c.readBody();
  }
  const out = await hit.r.handler(c);
  return { status: c.status || 200, body: out };
}
module.exports = { handle, settings, COOKIE, routes };
