'use strict';
const crypto = require('node:crypto');
const cfg = require('./config');
const { db, now, tx } = require('./db');
const S = require('./security');
const { HttpError, v, limiters } = S;
const { sendMail, mailEnabled, quote } = require('./services');
const { qr } = require('./qr');

const STAFF = new Set(['employee', 'admin', 'master']);
const ADMINS = new Set(['admin', 'master']);
// Who can do what (one sign-in for everyone; the role decides what opens):
//   master    Admin       everything: people, roles, prices, revenue, audit log, deleting
//   admin     Sub-admin   orders, requests, clients, staff and content; no prices, revenue, audit log or deleting
//   employee  Employee    only the orders assigned to them
//   developer Developer   own posts in Explore, own orders
//   client    Client      own orders and messages
const COOKIE = cfg.cookieSecure ? '__Host-gz' : 'gz';
const SERVICES = ['logo_start', 'brand_social', 'full_site', 'social_design', 'menus_flyers', 'website', 'online_store', 'mobile_app', 'dashboard', 'photography', 'event_coverage', 'university', 'lottery', 'other'];
const PRICE_KEY = { logo_start: 'logo', brand_social: 'brand', full_site: 'full', university: 'univ', lottery: 'lottery' };
const ORDER_STATUS = ['new', 'in_progress', 'draft_sent', 'submitted', 'in_review', 'delayed', 'delivered', 'cancelled'];
const DEFAULTS = { signup: 1, prices: { logo: { amt: 350, cur: 'SAR' }, brand: { amt: 700, cur: 'SAR' }, full: { amt: 1200, cur: 'SAR' }, lottery: { amt: 5, cur: 'USD' }, univ: { amt: 30, cur: 'USD' } } };

/* ---------- helpers ---------- */
const ttl = (role) => (STAFF.has(role) ? { idle: 1800, abs: 12 * 3600 } : { idle: 7 * 86400, abs: 30 * 86400 });
const cookieStr = (val, maxAge) => `${COOKIE}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cfg.cookieSecure ? '; Secure' : ''}`;
const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((p) => { const i = p.indexOf('='); return i < 0 ? ['', ''] : [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
const pubUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, country: u.country, phone: u.phone, totp_on: !!u.totp_on, needs2fa: ADMINS.has(u.role) && !u.totp_on });
const settings = async () => {
  const out = structuredClone(DEFAULTS);
  for (const r of (await db.prepare('SELECT k, v FROM settings').all())) { try { out[r.k] = JSON.parse(r.v); } catch { /* ignore */ } }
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
// "Chrome on Android" is enough for people to recognise a device; the full user agent is not kept.
const device = (ua = '') => {
  const find = (list) => (list.find(([re]) => re.test(ua)) || [null, 'Unknown'])[1];
  return `${find([[/Edg\//, 'Edge'], [/OPR\//, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])} on ${find([[/iPhone|iPad/, 'iOS'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']])}`;
};
async function loadSession(c) {
  const tok = parseCookies(c.req.headers.cookie)[COOKIE];
  if (!tok || tok.length > 80) return;
  const r = await db.prepare('SELECT s.id AS sid, s.csrf, s.last_seen, s.expires, u.id, u.email, u.name, u.role, u.status, u.phone, u.country, u.totp_on FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?').get(S.sha256(tok));
  if (!r) return;
  const t = now();
  if (r.expires < t || t - r.last_seen > ttl(r.role).idle || r.status !== 'active') { await db.prepare('DELETE FROM sessions WHERE id=?').run(r.sid); return; }
  if (t - r.last_seen > 60) await db.prepare('UPDATE sessions SET last_seen=? WHERE id=?').run(t, r.sid);
  c.session = { id: r.sid, csrf: r.csrf };
  c.user = { id: r.id, email: r.email, name: r.name, role: r.role, status: r.status, phone: r.phone, country: r.country, totp_on: r.totp_on };
}
async function startSession(c, u) {
  const tok = S.newToken(), csrf = S.newToken(), t = now(), L = ttl(u.role);
  await db.prepare('DELETE FROM sessions WHERE user_id=? AND expires<?').run(u.id, t);
  const n = (await db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id=?').get(u.id)).c;
  if (n >= 10) await db.prepare('DELETE FROM sessions WHERE id IN (SELECT id FROM sessions WHERE user_id=? ORDER BY last_seen LIMIT ?)').run(u.id, n - 9);
  await db.prepare('INSERT INTO sessions(id,user_id,csrf,created,last_seen,expires,ua) VALUES(?,?,?,?,?,?,?)').run(S.sha256(tok), u.id, csrf, t, t, t + L.abs, device(c.req.headers['user-agent']));
  c.cookies.push(cookieStr(tok, L.abs));
  return csrf;
}

/* ---------- one-time links (sent by email; without an email provider the Admin copies the link) ---------- */
async function makeLink(uid, kind, hours, pathName) {
  const tok = S.newToken();
  await db.prepare('DELETE FROM tokens WHERE user_id=? AND kind=?').run(uid, kind);
  await db.prepare('INSERT INTO tokens(hash,user_id,kind,expires) VALUES(?,?,?,?)').run(S.sha256(tok), uid, kind, now() + hours * 3600);
  return `${cfg.baseUrl}${pathName}?t=${tok}`;
}
async function mailToken(uid, email, kind, hours, subject, body, pathName) {
  if (!limiters.mail.hit(`${kind}:${email}`).ok) return false;
  const link = await makeLink(uid, kind, hours, pathName);
  return sendMail({ to: email, subject, text: `${body}\n\n${link}\n\nIf you did not expect this message, ignore it.\nGolden Zoom` });
}
const sendVerify = (uid, email, name) => mailToken(uid, email, 'verify', 24, 'Confirm your email', `Hello ${name},\nconfirm your email to activate your Golden Zoom account.`, '/app/verify/');
// Lets a new or locked-out person choose a password. Returns the link only when it could not be emailed.
async function inviteOrReset(u, subject, body) {
  if (mailEnabled() && await mailToken(u.id, u.email, 'reset', 72, subject, `Hello ${u.name},\n${body}`, '/app/reset/')) return null;
  return makeLink(u.id, 'reset', 72, '/app/reset/');
}
const takeToken = async (tok, kind) => {
  if (typeof tok !== 'string' || tok.length < 20 || tok.length > 80) throw new HttpError(400, 'invalid_token');
  const r = await db.prepare('SELECT user_id, expires FROM tokens WHERE hash=? AND kind=?').get(S.sha256(tok), kind);
  await db.prepare('DELETE FROM tokens WHERE hash=?').run(S.sha256(tok));
  if (!r || r.expires < now()) throw new HttpError(400, 'invalid_token');
  return r.user_id;
};

/* ---------- images ---------- */
async function saveImage(dataUrl) {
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
  await db.prepare('INSERT INTO media(name,body,created) VALUES(?,?,?)').run(name, buf, now());
  return name;
}
const dropImage = async (name) => { if (name) await db.prepare('DELETE FROM media WHERE name=?').run(name); };

/* ---------- routes ---------- */
const routes = [];
const route = (method, pattern, handler, opts = {}) => {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ method, re, keys, handler, ...opts });
};

route('GET', '/settings', async () => { const s = await settings(); return { signup: !!s.signup, prices: s.prices, mail: mailEnabled() }; });
route('GET', '/pricing', async (c) => {
  const want = c.query.get('cur');
  if (want && !/^[A-Z]{3}$/.test(want)) throw new HttpError(400, 'invalid_currency');
  c.noStore = false; c.cache = 'private, max-age=300';
  return quote(c.country, want || null);
});

/* auth */
route('POST', '/auth/register', async (c) => {
  rl('auth', c.ip);
  const b = c.body;
  if (!(await settings()).signup) throw new HttpError(403, 'signup_closed');
  const kind = v.oneOf(b.kind || 'client', 'kind', ['client', 'developer']); // staff accounts are created by an Admin, never here
  const name = v.str(b.name, 'name', 2, 80), email = v.email(b.email);
  S.checkPassword(b.password, email);
  const phone = v.phone(b.phone), country = v.cc(b.country);
  const pw = await S.hashPassword(b.password); // same cost whether or not the email exists
  const exists = await db.prepare('SELECT id FROM users WHERE email=?').get(email);
  if (!exists) {
    const r = await db.prepare("INSERT INTO users(email,name,phone,country,pw,role,status,created) VALUES(?,?,?,?,?,?,'active',?) ON CONFLICT(email) DO NOTHING RETURNING id")
      .get(email, name, phone, country, pw, kind, now());
    if (r && mailEnabled()) await sendVerify(r.id, email, name);
  }
  return { ok: true, confirm: mailEnabled() }; // identical answer either way: no account discovery
});
route('POST', '/auth/verify', async (c) => {
  rl('auth', c.ip);
  const uid = await takeToken(c.body.token, 'verify');
  await db.prepare('UPDATE users SET email_ok=1 WHERE id=?').run(uid);
  return { ok: true };
});
route('POST', '/auth/login', async (c) => {
  rl('auth', c.ip);
  const email = v.email(c.body.email);
  rl('login', S.hmac(email));
  const password = typeof c.body.password === 'string' ? c.body.password.slice(0, 200) : '';
  const u = await db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!u) { await S.dummyVerify(password); throw new HttpError(401, 'invalid_credentials'); }
  if (u.locked_until > now()) throw new HttpError(429, 'locked', { retry: u.locked_until - now() });
  const fail = async () => {
    const f = u.fails + 1;
    await db.prepare('UPDATE users SET fails=?, locked_until=? WHERE id=?').run(f, f % 5 === 0 ? now() + Math.min(900 * 2 ** (f / 5 - 1), 86400) : 0, u.id);
    await audit(c, 'login_failed', u.id);
    throw new HttpError(401, 'invalid_credentials');
  };
  if (!(await S.verifyPassword(password, u.pw))) await fail();
  if (!u.email_ok && mailEnabled()) { // the password is right: send a fresh link, which also covers accounts made before email was connected
    await sendVerify(u.id, email, u.name);
    throw new HttpError(403, 'email_not_verified');
  }
  if (u.status !== 'active') throw new HttpError(403, u.status === 'pending' ? 'account_pending' : 'account_suspended');
  if (u.totp_on) {
    const code = typeof c.body.code === 'string' ? c.body.code.replace(/\s/g, '') : '';
    if (!code) throw new HttpError(401, 'code_required');
    const step = S.totpVerify(u.totp_secret, code, u.totp_last);
    if (step) await db.prepare('UPDATE users SET totp_last=? WHERE id=?').run(step, u.id);
    else if (/^[a-f0-9]{10}$/.test(code) && (await db.prepare('DELETE FROM recovery WHERE user_id=? AND code=?').run(u.id, S.sha256(code))).changes) await audit(c, 'recovery_code_used', u.id);
    else await fail();
  }
  await db.prepare('UPDATE users SET fails=0, locked_until=0, last_login=? WHERE id=?').run(now(), u.id);
  const csrf = await startSession(c, u); // new session id on every login (no fixation)
  c.user = u; await audit(c, 'login', u.id);
  return { user: pubUser(u), csrf };
});
route('POST', '/auth/logout', async (c) => {
  if (c.session) await db.prepare('DELETE FROM sessions WHERE id=?').run(c.session.id);
  c.cookies.push(cookieStr('', 0));
  return { ok: true };
}, { noCsrf: true });
route('POST', '/auth/forgot', async (c) => {
  rl('auth', c.ip);
  const email = v.email(c.body.email);
  const u = await db.prepare("SELECT id, name FROM users WHERE email=? AND status='active'").get(email);
  if (u) await mailToken(u.id, email, 'reset', 1, 'Reset your password', `Hello ${u.name},\nuse this link to choose a new password.`, '/app/reset/');
  return { ok: true };
});
route('POST', '/auth/reset', async (c) => {
  rl('auth', c.ip);
  const uid = await takeToken(c.body.token, 'reset');
  const u = await db.prepare('SELECT email FROM users WHERE id=?').get(uid);
  S.checkPassword(c.body.password, u.email);
  await db.prepare('UPDATE users SET pw=?, fails=0, locked_until=0, email_ok=1 WHERE id=?').run(await S.hashPassword(c.body.password), uid);
  await db.prepare('DELETE FROM sessions WHERE user_id=?').run(uid);
  await audit(c, 'password_reset', uid);
  return { ok: true };
});

// Creates the first Admin, or gives a locked-out Admin a new password. Works only while ADMIN_SETUP_CODE is set on the server,
// and every code works once. The person chooses the password here, so nobody ever has to send one.
const setupOpen = async () => cfg.setupCode.length >= 16 && (await settings()).setup_used !== S.sha256(cfg.setupCode);
route('GET', '/auth/setup', async () => ({ open: await setupOpen() }));
route('POST', '/auth/setup', async (c) => {
  rl('auth', c.ip); rl('login', 'setup');
  if (!(await setupOpen())) throw new HttpError(403, 'setup_closed');
  if (!S.same(S.sha256(String(c.body.code || '')), S.sha256(cfg.setupCode))) { await audit(c, 'setup_failed'); throw new HttpError(401, 'invalid_setup_code'); }
  const email = v.email(c.body.email), name = v.str(c.body.name, 'name', 2, 80);
  S.checkPassword(c.body.password, email);
  const pw = await S.hashPassword(c.body.password);
  await tx(async () => {
    if (!(await setupOpen())) throw new HttpError(403, 'setup_closed');
    const u = await db.prepare(`INSERT INTO users(email,name,pw,role,status,email_ok,created) VALUES(?,?,?,'master','active',1,?)
      ON CONFLICT(email) DO UPDATE SET name=excluded.name, pw=excluded.pw, role='master', status='active', email_ok=1, fails=0, locked_until=0, totp_on=0, totp_secret=NULL, totp_last=0 RETURNING id`).get(email, name, pw, now());
    await db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    await db.prepare('DELETE FROM recovery WHERE user_id=?').run(u.id);
    await putSetting('setup_used', S.sha256(cfg.setupCode));
    await audit(c, 'admin_setup', u.id);
  });
  return { ok: true };
});

/* me */
route('GET', '/me', async (c) => { return c.user ? { user: pubUser(c.user), csrf: c.session.csrf } : { user: null }; });
route('POST', '/me/password', async (c) => {
  needAuth(c); rl('login', `pw${c.user.id}`);
  const row = await db.prepare('SELECT pw FROM users WHERE id=?').get(c.user.id);
  if (!(await S.verifyPassword(String(c.body.current || ''), row.pw))) throw new HttpError(401, 'invalid_credentials');
  S.checkPassword(c.body.next, c.user.email);
  await db.prepare('UPDATE users SET pw=? WHERE id=?').run(await S.hashPassword(c.body.next), c.user.id);
  await db.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').run(c.user.id, c.session.id);
  await audit(c, 'password_changed', c.user.id);
  return { ok: true };
});
route('POST', '/me/2fa/setup', async (c) => {
  needAuth(c);
  if (c.user.totp_on) throw new HttpError(409, 'already_enabled');
  const secret = S.totpSecret();
  await db.prepare('UPDATE users SET totp_secret=? WHERE id=?').run(secret, c.user.id);
  const uri = S.totpUri(secret, c.user.email);
  return { secret, uri, qr: qr(uri) };
});
route('POST', '/me/2fa/enable', async (c) => {
  needAuth(c); rl('login', `2fa${c.user.id}`);
  const u = await db.prepare('SELECT totp_secret, totp_on FROM users WHERE id=?').get(c.user.id);
  if (u.totp_on || !u.totp_secret) throw new HttpError(409, 'not_pending');
  const step = S.totpVerify(u.totp_secret, String(c.body.code || ''), 0);
  if (!step) throw new HttpError(400, 'invalid_code');
  const codes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex'));
  await tx(async () => {
    await db.prepare('UPDATE users SET totp_on=1, totp_last=? WHERE id=?').run(step, c.user.id);
    await db.prepare('DELETE FROM recovery WHERE user_id=?').run(c.user.id);
    for (const x of codes) await db.prepare('INSERT INTO recovery(user_id,code) VALUES(?,?)').run(c.user.id, S.sha256(x));
  });
  await audit(c, '2fa_enabled', c.user.id);
  return { recovery: codes };
});
route('GET', '/me/sessions', async (c) => {
  needAuth(c);
  const rows = await db.prepare('SELECT id, ua, created, last_seen FROM sessions WHERE user_id=? AND expires>? ORDER BY last_seen DESC').all(c.user.id, now());
  return { sessions: rows.map((r) => ({ device: r.ua || 'Unknown', created: r.created, last_seen: r.last_seen, current: r.id === c.session.id })) };
});
route('DELETE', '/me/sessions', async (c) => { // sign out everywhere else
  needAuth(c);
  const r = await db.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').run(c.user.id, c.session.id);
  await audit(c, 'other_sessions_ended', c.user.id);
  return { ended: r.changes };
});
route('GET', '/me/export', async (c) => {
  needAuth(c);
 
  const id = c.user.id;
  return {
    exported: new Date().toISOString(), profile: pubUser(c.user),
    orders: (await db.prepare('SELECT ref, service, brief, status, created FROM orders WHERE user_id=?').all(id)),
    posts: (await db.prepare('SELECT title, cat, descr, status, created FROM posts WHERE user_id=?').all(id)),
    reviews: (await db.prepare('SELECT rating, body, status, created FROM reviews WHERE user_id=?').all(id)),
  };
});
route('DELETE', '/me', async (c) => {
  needAuth(c);
  if (ADMINS.has(c.user.role)) throw new HttpError(403, 'forbidden');
  const row = await db.prepare('SELECT pw FROM users WHERE id=?').get(c.user.id);
  if (!(await S.verifyPassword(String(c.body.password || ''), row.pw))) throw new HttpError(401, 'invalid_credentials');
  for (const p of (await db.prepare('SELECT img FROM posts WHERE user_id=?').all(c.user.id))) await dropImage(p.img);
  await audit(c, 'account_deleted', c.user.id);
  await db.prepare('DELETE FROM users WHERE id=?').run(c.user.id); // orders are kept without the link (accounting records)
  c.cookies.push(cookieStr('', 0));
  return { ok: true };
});

/* orders */
const ORDER_COLS = 'o.id, o.ref, o.service, o.status, o.brief, o.created, o.updated';
// Loads one order and checks the person may open it. Orders of other people answer "not found", so ids cannot be probed.
async function openOrder(c) {
  needAuth(c);
  if (ADMINS.has(c.user.role)) needStaff(c, true);
  const o = await db.prepare('SELECT o.*, u.name AS client, u.email AS client_email, a.name AS assignee FROM orders o LEFT JOIN users u ON u.id=o.user_id LEFT JOIN users a ON a.id=o.assigned_to WHERE o.id=?').get(idParam(c));
  const mine = o && o.user_id === c.user.id, work = o && c.user.role === 'employee' && o.assigned_to === c.user.id;
  if (!o || !(ADMINS.has(c.user.role) || mine || work)) throw new HttpError(404, 'not_found');
  return { o, staff: ADMINS.has(c.user.role) || work };
}
route('GET', '/orders', async (c) => {
  needAuth(c);
  if (ADMINS.has(c.user.role)) {
    needStaff(c, true);
    return { orders: await db.prepare(`SELECT ${ORDER_COLS}, o.amount_usd, o.country, o.assigned_to, u.name AS client, a.name AS assignee FROM orders o LEFT JOIN users u ON u.id=o.user_id LEFT JOIN users a ON a.id=o.assigned_to ORDER BY o.id DESC LIMIT 200`).all() };
  }
  if (c.user.role === 'employee') return { orders: await db.prepare(`SELECT ${ORDER_COLS}, u.name AS client FROM orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.assigned_to=? ORDER BY o.updated DESC LIMIT 200`).all(c.user.id) };
  return { orders: await db.prepare(`SELECT ${ORDER_COLS} FROM orders o WHERE o.user_id=? ORDER BY o.id DESC LIMIT 100`).all(c.user.id) };
});
route('GET', '/orders/:id', async (c) => {
  const { o, staff } = await openOrder(c), admin = ADMINS.has(c.user.role);
  const notes = await db.prepare(`SELECT id, author, staff, internal, body, created FROM order_notes WHERE order_id=? ${staff ? '' : 'AND internal=0'} ORDER BY id LIMIT 300`).all(o.id);
  return {
    order: { id: o.id, ref: o.ref, service: o.service, status: o.status, brief: o.brief, created: o.created, updated: o.updated, ...(staff ? { client: o.client } : {}), ...(admin ? { client_email: o.client_email, amount_usd: o.amount_usd, assigned_to: o.assigned_to, assignee: o.assignee, utm: o.utm } : {}) },
    notes: notes.map((n) => ({ ...n, staff: !!n.staff, internal: !!n.internal })), staff,
  };
});
route('POST', '/orders', async (c) => {
  needAuth(c); rl('write', c.ip);
  const service = v.oneOf(c.body.service, 'service', SERVICES);
  const brief = v.str(c.body.brief, 'brief', 0, 2000, { allowEmpty: true });
  const utm = v.str(c.body.utm, 'utm', 0, 200, { allowEmpty: true });
  const key = PRICE_KEY[service], p = key && (await settings()).prices[key];
  const usd = p ? Math.round((p.cur === 'USD' ? p.amt : p.amt / quote(null).sar) * 100) / 100 : null;
  const out = await tx(async () => {
    const t = now();
    const { id } = await db.prepare('INSERT INTO orders(ref,user_id,service,brief,country,amount_usd,utm,created,updated) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id').get(S.newToken(12), c.user.id, service, brief, c.user.country, usd, utm, t, t);
    const ref = `GZ-${1000 + id}`;
    await db.prepare('UPDATE orders SET ref=? WHERE id=?').run(ref, id);
    return { id, ref };
  });
  c.status = 201;
  return out;
});
route('PATCH', '/orders/:id', async (c) => {
  const { o, staff } = await openOrder(c);
  if (!staff) throw new HttpError(403, 'forbidden');
  const { status, amount_usd: amount, assigned_to: who } = c.body;
  if (c.user.role === 'employee' && (amount !== undefined || who !== undefined)) throw new HttpError(403, 'forbidden');
  if (status !== undefined) v.oneOf(status, 'status', ORDER_STATUS);
  if (amount !== undefined && amount !== null && (typeof amount !== 'number' || !(amount >= 0) || amount > 1e6)) throw new HttpError(400, 'invalid_amount');
  if (who !== undefined && who !== null && !(await db.prepare("SELECT 1 AS ok FROM users WHERE id=? AND role IN ('employee','admin','master') AND status='active'").get(v.int(who, 'assignee', 1, 2 ** 31)))) throw new HttpError(400, 'invalid_assignee');
  await db.prepare('UPDATE orders SET status=?, amount_usd=?, assigned_to=?, updated=? WHERE id=?')
    .run(status === undefined ? o.status : status, amount === undefined ? o.amount_usd : amount, who === undefined ? o.assigned_to : who, now(), o.id);
  await audit(c, 'order_updated', o.id, JSON.stringify({ status, amount, assigned_to: who }));
  return { ok: true };
});
route('POST', '/orders/:id/notes', async (c) => {
  const { o, staff } = await openOrder(c);
  rl('write', c.ip);
  const body = v.str(c.body.body, 'message', 1, 2000), internal = staff && c.body.internal === true;
  await db.prepare('INSERT INTO order_notes(order_id,user_id,author,staff,internal,body,created) VALUES(?,?,?,?,?,?,?)').run(o.id, c.user.id, c.user.name, staff ? 1 : 0, internal ? 1 : 0, body, now());
  await db.prepare('UPDATE orders SET updated=? WHERE id=?').run(now(), o.id);
  c.status = 201;
  return { ok: true };
});
route('DELETE', '/orders/:id', async (c) => {
  needMaster(c);
  const r = await db.prepare('DELETE FROM orders WHERE id=?').run(idParam(c));
  if (!r.changes) throw new HttpError(404, 'not_found');
  await audit(c, 'order_deleted', c.params.id);
  return { ok: true };
});

/* explore posts */
const CATS = ['dev', 'it', 'photo', 'eng'];
route('GET', '/posts', async (c) => {
  const cat = c.query.get('cat');
  if (cat && !CATS.includes(cat)) throw new HttpError(400, 'invalid_cat');
  c.cache = 'public, max-age=60';
  const rows = await db.prepare(`SELECT id, title, author, cat, descr, img, rsum, rn FROM posts WHERE status='live' ${cat ? 'AND cat=?' : ''} ORDER BY id DESC LIMIT 60`).all(...(cat ? [cat] : []));
  return { posts: rows.map((r) => ({ id: r.id, title: r.title, author: r.author, cat: r.cat, descr: r.descr, img: r.img ? `/media/${r.img}` : null, rating: r.rn ? Math.round((r.rsum / r.rn) * 10) / 10 : 0, n: r.rn })) };
});
route('GET', '/me/posts', async (c) => { needAuth(c); return { posts: await db.prepare('SELECT id, title, cat, status, rsum, rn, created FROM posts WHERE user_id=? ORDER BY id DESC LIMIT 100').all(c.user.id) }; });
route('POST', '/posts', async (c) => {
  needAuth(c); rl('write', c.ip);
  if (c.user.role === 'client') throw new HttpError(403, 'forbidden');
  const title = v.str(c.body.title, 'title', 3, 100), cat = v.oneOf(c.body.cat, 'cat', CATS), descr = v.str(c.body.descr, 'descr', 0, 600, { allowEmpty: true });
  const img = c.body.img ? await saveImage(c.body.img) : null;
  const live = STAFF.has(c.user.role);
  const { id } = await db.prepare('INSERT INTO posts(user_id,title,author,cat,descr,img,status,created) VALUES(?,?,?,?,?,?,?,?) RETURNING id').get(c.user.id, title, c.user.name, cat, descr, img, live ? 'live' : 'pending', now());
  c.status = 201;
  return { id, status: live ? 'live' : 'pending' };
}, { bodyLimit: 2.4 * 1024 * 1024 });
route('POST', '/posts/:id/rate', async (c) => {
  needAuth(c); rl('write', c.ip);
  const id = idParam(c), val = v.int(c.body.v, 'rating', 1, 5);
  const p = await db.prepare("SELECT user_id FROM posts WHERE id=? AND status='live'").get(id);
  if (!p) throw new HttpError(404, 'not_found');
  if (p.user_id === c.user.id) throw new HttpError(403, 'own_post');
  await tx(async () => {
    if ((await db.prepare('INSERT INTO post_ratings(post_id,user_id,v) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(id, c.user.id, val)).changes === 0) throw new HttpError(409, 'already_rated');
    await db.prepare('UPDATE posts SET rsum=rsum+?, rn=rn+1 WHERE id=?').run(val, id);
  });
  return { ok: true };
});

/* site reviews */
route('GET', '/reviews', async (c) => {
  c.cache = 'public, max-age=60';
  return { reviews: (await db.prepare("SELECT author, rating, body FROM reviews WHERE status='live' ORDER BY id DESC LIMIT 20").all()) };
});
route('POST', '/reviews', async (c) => {
  needAuth(c); rl('write', c.ip);
  const rating = v.int(c.body.rating, 'rating', 1, 5), body = v.str(c.body.body, 'body', 0, 600, { allowEmpty: true });
  if ((await db.prepare('SELECT 1 AS ok FROM reviews WHERE user_id=? AND created>?').get(c.user.id, now() - 86400))) throw new HttpError(429, 'rate_limited');
  await db.prepare('INSERT INTO reviews(user_id,author,rating,body,created) VALUES(?,?,?,?,?)').run(c.user.id, c.user.name.split(' ')[0], rating, body, now());
  c.status = 201;
  return { ok: true };
});

/* leads (public form) */
route('POST', '/leads', async (c) => {
  rl('lead', c.ip);
  if (c.body.website) return { ok: true }; // honeypot field: real people leave it empty
  const type = v.oneOf(c.body.type, 'type', ['project', 'join', 'contact']);
  await db.prepare('INSERT INTO leads(type,name,email,phone,country,service,msg,utm,created) VALUES(?,?,?,?,?,?,?,?,?)').run(
    type, v.str(c.body.name, 'name', 2, 80), v.email(c.body.email), v.phone(c.body.phone), v.cc(c.body.country),
    v.str(c.body.service, 'service', 0, 60, { allowEmpty: true }), v.str(c.body.msg, 'msg', 0, 2000, { allowEmpty: true }), v.str(c.body.utm, 'utm', 0, 200, { allowEmpty: true }), now());
  c.status = 201;
  return { ok: true };
});

/* analytics (first-party, consent-gated on the client, no raw IP, no cookies) */
route('POST', '/e', async (c) => {
  rl('ev', c.ip);
  const p = v.str(c.body.p, 'path', 1, 200);
  if (!/^\/[A-Za-z0-9\-._~/]*$/.test(p)) throw new HttpError(400, 'invalid_path');
  let ref = '';
  try { if (c.body.r) ref = new URL(String(c.body.r).slice(0, 300)).hostname.slice(0, 80); } catch { ref = ''; }
  if (ref && ref === new URL(cfg.baseUrl).hostname) ref = '';
  const lang = c.body.l === 'ar' ? 'ar' : 'en';
  await db.prepare('INSERT INTO events(day,path,ref,country,lang,vid) VALUES(?,?,?,?,?,?)').run(S.day(), p, ref, c.country || 'ZZ', lang, S.ipHash(c.ip, c.req.headers['user-agent'] || ''));
  c.status = 204;
  return null;
});

/* admin: people */
const USER_COLS = 'id, name, email, role, status, totp_on, last_login, created';
const userRow = (id) => db.prepare(`SELECT ${USER_COLS} FROM users WHERE id=?`).get(id);
route('GET', '/admin/users', async (c) => { needStaff(c, true); return { users: await db.prepare(`SELECT ${USER_COLS} FROM users ORDER BY id DESC LIMIT 300`).all() }; });
route('POST', '/admin/users', async (c) => {
  needStaff(c, true);
  const master = c.user.role === 'master';
  const name = v.str(c.body.name, 'name', 2, 80), email = v.email(c.body.email), role = v.oneOf(c.body.role || 'employee', 'role', ['client', 'developer', 'employee', 'admin']);
  if (role === 'admin' && !master) throw new HttpError(403, 'forbidden');
  const active = master || role === 'client'; // staff added by a Sub-admin wait for the Admin
  const r = await db.prepare('INSERT INTO users(email,name,pw,role,status,email_ok,created) VALUES(?,?,?,?,?,1,?) ON CONFLICT(email) DO NOTHING RETURNING id')
    .get(email, name, await S.hashPassword(S.newToken(24)), role, active ? 'active' : 'pending', now());
  if (!r) throw new HttpError(409, 'exists');
  await audit(c, 'user_created', r.id, `${role}/${active ? 'active' : 'pending'}`);
  const link = active ? await inviteOrReset({ id: r.id, email, name }, 'Welcome to Golden Zoom', 'your account is ready. Choose your password with this link.') : null;
  c.status = 201;
  return { user: await userRow(r.id), ...(master && link ? { link } : {}) };
});
route('PATCH', '/admin/users/:id', async (c) => {
  needStaff(c, true);
  const id = idParam(c), t = await db.prepare('SELECT * FROM users WHERE id=?').get(id), master = c.user.role === 'master';
  if (!t) throw new HttpError(404, 'not_found');
  const action = v.oneOf(c.body.action, 'action', ['approve', 'role', 'suspend', 'activate', 'reset']);
  if (id === c.user.id || t.role === 'master') throw new HttpError(403, 'forbidden'); // nobody edits an Admin or themselves here
  if (!master && (t.role === 'admin' || ['approve', 'role', 'reset'].includes(action) || (action === 'activate' && t.status === 'pending'))) throw new HttpError(403, 'forbidden');
  let link = null;
  if (action === 'approve') {
    if (t.status !== 'pending') throw new HttpError(409, 'not_pending');
    await db.prepare("UPDATE users SET status='active' WHERE id=?").run(id);
    if (!t.last_login) link = await inviteOrReset(t, 'Your Golden Zoom account is approved', 'your account was approved. Choose your password with this link.');
  } else if (action === 'reset') {
    if (t.status !== 'active') throw new HttpError(409, 'not_active');
    link = await inviteOrReset(t, 'Choose a new password', 'an Admin sent you this link to choose a new password.');
  } else if (action === 'role') {
    await db.prepare('UPDATE users SET role=? WHERE id=?').run(v.oneOf(c.body.role, 'role', ['client', 'developer', 'employee', 'admin']), id);
    await db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); // new access starts with a new sign-in
  } else {
    await db.prepare('UPDATE users SET status=? WHERE id=?').run(action === 'suspend' ? 'suspended' : 'active', id);
    if (action === 'suspend') await db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
  }
  await audit(c, `user_${action}`, id, c.body.role);
  return { user: await userRow(id), ...(link ? { link } : {}) };
});
route('DELETE', '/admin/users/:id', async (c) => {
  needMaster(c);
  const id = idParam(c), t = await db.prepare('SELECT role FROM users WHERE id=?').get(id);
  if (!t) throw new HttpError(404, 'not_found');
  if (id === c.user.id || t.role === 'master') throw new HttpError(403, 'forbidden');
  for (const p of (await db.prepare('SELECT img FROM posts WHERE user_id=?').all(id))) await dropImage(p.img);
  await db.prepare('DELETE FROM users WHERE id=?').run(id);
  await audit(c, 'user_deleted', id);
  return { ok: true };
});

/* admin: content, leads, settings, audit, stats */
route('GET', '/admin/posts', async (c) => { needStaff(c, true); return { posts: (await db.prepare('SELECT id, title, author, cat, descr, status, img FROM posts ORDER BY id DESC LIMIT 200').all()).map((p) => ({ ...p, img: p.img ? `/media/${p.img}` : null })) }; });
route('PATCH', '/admin/posts/:id', async (c) => {
  needStaff(c, true);
  const id = idParam(c), a = v.oneOf(c.body.action, 'action', ['approve', 'hide']);
  if (!(await db.prepare('UPDATE posts SET status=? WHERE id=?').run(a === 'approve' ? 'live' : 'pending', id)).changes) throw new HttpError(404, 'not_found');
  await audit(c, `post_${a}`, id);
  return { ok: true };
});
route('DELETE', '/admin/posts/:id', async (c) => {
  needStaff(c, true);
  const id = idParam(c), p = await db.prepare('SELECT img FROM posts WHERE id=?').get(id);
  if (!p) throw new HttpError(404, 'not_found');
  await dropImage(p.img); await db.prepare('DELETE FROM posts WHERE id=?').run(id); await audit(c, 'post_deleted', id);
  return { ok: true };
});
route('GET', '/admin/reviews', async (c) => { needStaff(c, true); return { reviews: (await db.prepare('SELECT id, author, rating, body, status FROM reviews ORDER BY id DESC LIMIT 100').all()) }; });
route('PATCH', '/admin/reviews/:id', async (c) => {
  needStaff(c, true);
  const a = v.oneOf(c.body.action, 'action', ['approve', 'hide']);
  if (!(await db.prepare('UPDATE reviews SET status=? WHERE id=?').run(a === 'approve' ? 'live' : 'pending', idParam(c))).changes) throw new HttpError(404, 'not_found');
  await audit(c, `review_${a}`, c.params.id);
  return { ok: true };
});
route('GET', '/admin/leads', async (c) => { needStaff(c, true); return { leads: (await db.prepare('SELECT id, type, name, email, phone, country, service, msg, status, created FROM leads ORDER BY id DESC LIMIT 200').all()) }; });
route('PATCH', '/admin/leads/:id', async (c) => {
  needStaff(c, true);
  if (!(await db.prepare('UPDATE leads SET status=? WHERE id=?').run(v.oneOf(c.body.status, 'status', ['new', 'contacted', 'closed']), idParam(c))).changes) throw new HttpError(404, 'not_found');
  return { ok: true };
});
route('PATCH', '/admin/settings', async (c) => {
  needStaff(c, true);
  const b = c.body;
  if (b.signup !== undefined) { if (typeof b.signup !== 'boolean') throw new HttpError(400, 'invalid_signup'); await putSetting('signup', b.signup ? 1 : 0); }
  if (b.prices !== undefined) {
    if (c.user.role !== 'master') throw new HttpError(403, 'forbidden');
    const cur = (await settings()).prices;
    for (const [k, p] of Object.entries(b.prices)) {
      if (!cur[k] || typeof p !== 'object' || p === null) throw new HttpError(400, 'invalid_prices');
      if (typeof p.amt !== 'number' || !(p.amt >= 0) || p.amt > 100000 || !['USD', 'SAR'].includes(p.cur)) throw new HttpError(400, 'invalid_prices');
      cur[k] = { amt: p.amt, cur: p.cur };
    }
    await putSetting('prices', cur);
  }
  await audit(c, 'settings_changed', null, JSON.stringify(Object.keys(b)));
  const s = await settings();
  return { signup: !!s.signup, prices: s.prices };
});
route('GET', '/admin/audit', async (c) => {
  needMaster(c);
  const rows = await db.prepare('SELECT ts, actor, action, target, detail FROM audit ORDER BY id DESC LIMIT 200').all();
  const names = Object.fromEntries((await db.prepare('SELECT id, name FROM users').all()).map((u) => [u.id, u.name]));
  return { audit: rows.map((r) => ({ ...r, who: r.actor === 'anon' ? 'Visitor' : names[/^u(\d+)/.exec(r.actor)[1]] || 'Deleted account' })) };
});
route('GET', '/admin/stats', async (c) => {
  needStaff(c, true);
  const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const since = d(30), t30 = now() - 30 * 86400, week = now() - 7 * 86400;
  const q = (sql, ...p) => db.prepare(sql).all(...p);
  const perDay = {};
  for (const o of await q('SELECT created FROM orders WHERE created>=?', week)) { const k = new Date(o.created * 1000).toISOString().slice(0, 10); perDay[k] = (perDay[k] || 0) + 1; }
  const out = {
    visits: await q('SELECT day, COUNT(*) AS n, COUNT(DISTINCT vid) AS u FROM events WHERE day>=? GROUP BY day ORDER BY day', d(13)),
    pages: await q('SELECT path, COUNT(*) AS n FROM events WHERE day>=? GROUP BY path ORDER BY n DESC LIMIT 8', since),
    countries: await q("SELECT country, COUNT(*) AS n FROM events WHERE day>=? GROUP BY country ORDER BY n DESC LIMIT 8", since),
    referrers: await q("SELECT ref, COUNT(*) AS n FROM events WHERE day>=? AND ref<>'' GROUP BY ref ORDER BY n DESC LIMIT 8", since),
    languages: await q('SELECT lang, COUNT(*) AS n FROM events WHERE day>=? GROUP BY lang', since),
    ordersByStatus: await q('SELECT status, COUNT(*) AS n FROM orders GROUP BY status'),
    ordersWeek: Object.keys(perDay).sort().map((day) => ({ day, n: perDay[day] })),
    delayed: await q("SELECT ref, service, CAST((?-updated)/86400 AS INTEGER) AS days FROM orders WHERE status='delayed' ORDER BY updated LIMIT 10", now()),
    byService: await q('SELECT service, COUNT(*) AS n FROM orders WHERE created>=? GROUP BY service ORDER BY n DESC LIMIT 6', t30),
    newClients: (await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='client' AND created>=?").get(t30)).n,
    leads: (await db.prepare('SELECT COUNT(*) AS n FROM leads WHERE created>=?').get(t30)).n,
    team: await q("SELECT u.name, u.role, COUNT(p.id) AS posts, CASE WHEN SUM(p.rn)>0 THEN ROUND(CAST(SUM(p.rsum) AS NUMERIC)*1.0/SUM(p.rn),1) ELSE 0 END AS rating FROM users u LEFT JOIN posts p ON p.user_id=u.id AND p.status='live' WHERE u.role IN ('developer','employee') AND u.status='active' GROUP BY u.id ORDER BY posts DESC LIMIT 10"),
  };
  if (c.user.role === 'master') out.revenue30 = (await db.prepare("SELECT COALESCE(SUM(amount_usd),0) AS s FROM orders WHERE status='delivered' AND updated>=?").get(t30)).s;
  return out;
});

/* ---------- dispatcher ---------- */
async function handle(c) {
  rl('api', c.ip);
  await loadSession(c);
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
