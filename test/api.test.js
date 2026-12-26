'use strict';
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gz-'));
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: tmp, DB_FILE: path.join(tmp, 't.db'), DIST_DIR: path.join(tmp, 'dist'),
  SCRYPT_N: '1024', ADMIN_SETUP_CODE: 'test-setup-code-0123456789', DISABLE_RATES_FETCH: '1', TRUST_PROXY: '1', BASE_URL: 'http://localhost:8080',
});
fs.mkdirSync(path.join(tmp, 'dist/en'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'dist/assets'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'dist/en/index.html'), '<h1>Home</h1>');
fs.writeFileSync(path.join(tmp, 'dist/404.html'), '<h1>Not found</h1>');
const css = 'body{margin:0}'.repeat(80);
fs.writeFileSync(path.join(tmp, 'dist/assets/a.css'), css);
fs.writeFileSync(path.join(tmp, 'dist/assets/a.css.br'), zlib.brotliCompressSync(css));

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server/index');
const S = require('../server/security');
const { db, ready, close, kind } = require('../server/db');
const svc = require('../server/services');

let server, base, n = 0;
const ip = () => `10.1.${(n >> 8) & 255}.${n++ & 255}`;
before(async () => { await ready; server = createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { await new Promise((r) => server.close(r)); await close(); });

function client(addr = ip()) {
  let cookie = '', csrf = '';
  return {
    ip: addr,
    async req(method, p, body, headers = {}) {
      const r = await fetch(base + p, {
        method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body),
        headers: { 'content-type': 'application/json', 'x-forwarded-for': addr, ...(cookie ? { cookie } : {}), ...(csrf && method !== 'GET' ? { 'x-csrf-token': csrf } : {}), ...headers },
      });
      const sc = r.headers.getSetCookie();
      if (sc.length) cookie = sc[0].split(';')[0].endsWith('=') ? '' : sc[0].split(';')[0];
      const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not json */ }
      if (j && j.csrf) csrf = j.csrf;
      return { s: r.status, j, h: r.headers, t, setCookie: sc };
    },
  };
}
const raw = (p, headers = {}) => new Promise((res, rej) => {
  const u = new URL(base); const q = http.request({ host: u.hostname, port: u.port, path: p, method: 'GET', headers }, (r) => { let d = ''; r.on('data', (x) => (d += x)); r.on('end', () => res({ s: r.statusCode, h: r.headers, t: d })); });
  q.on('error', rej); q.end();
});
const token = (email) => { const m = svc.outbox.filter((x) => x.to === email).pop(); return m && /\?t=([\w-]+)/.exec(m.text)[1]; };
let uid = 0;
async function signup(kind = 'client', extra = {}) {
  const c = client(); const email = `user${++uid}@example.com`, password = 'Correct-Horse-Battery-9';
  assert.equal((await c.req('POST', '/api/auth/register', { name: 'Test User', email, password, kind, ...extra })).s, 200);
  assert.equal((await c.req('POST', '/api/auth/verify', { token: token(email) })).s, 200);
  const l = await c.req('POST', '/api/auth/login', { email, password });
  return { c, email, password, login: l };
}
async function mkStaff(role, withTotp = true) {
  const email = `${role}${++uid}@example.com`, password = 'Staff-Pass-Phrase-77';
  const { id } = await db.prepare("INSERT INTO users(email,name,pw,role,status,email_ok,created) VALUES(?,?,?,?, 'active',1,?) RETURNING id").get(email, `${role} person`, await S.hashPassword(password), role, 1);
  const c = client();
  let l = await c.req('POST', '/api/auth/login', { email, password });
  assert.equal(l.s, 200);
  let secret = null;
  if (withTotp) {
    secret = (await c.req('POST', '/api/me/2fa/setup', {})).j.secret;
    assert.equal((await c.req('POST', '/api/me/2fa/enable', { code: S.totpNow(secret) })).s, 200);
  }
  return { c, id, email, password, secret };
}

describe('transport and headers', () => {
  test('security headers on pages and API, nothing leaks the stack', async () => {
    const a = await client().req('GET', '/api/settings'); const p = await raw('/en/');
    for (const r of [a, { h: { get: (k) => p.h[k.toLowerCase()] ?? null } }]) {
      assert.match(r.h.get('content-security-policy'), /default-src 'none'.*script-src 'self'/);
      assert.equal(r.h.get('x-content-type-options'), 'nosniff'); assert.equal(r.h.get('x-frame-options'), 'DENY');
      assert.equal(r.h.get('x-powered-by'), null); assert.equal(r.h.get('server'), null);
    }
    assert.match(a.h.get('cache-control'), /no-store/);
  });
  test('static: brotli, immutable cache for assets, ETag 304, SEO-safe 404', async () => {
    const r = await raw('/assets/a.css', { 'accept-encoding': 'br' });
    assert.equal(r.h['content-encoding'], 'br'); assert.match(r.h['cache-control'], /immutable/);
    assert.equal((await raw('/assets/a.css', { 'if-none-match': r.h.etag })).s, 304);
    assert.equal((await raw('/nope/')).s, 404);
  });
  test('path traversal and odd paths never read files outside dist', async () => {
    for (const p of ['/..%2f..%2fetc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/assets/..%2f..%2f..%2fserver/config.js', '/en/%00', '/media/..%2f..%2fapp.db']) {
      const r = await raw(p); assert.ok([400, 404].includes(r.s), `${p} -> ${r.s}`); assert.doesNotMatch(r.t, /root:|APP_SECRET|DatabaseSync/);
    }
  });
  test('/app links in emails redirect to the language pages', async () => {
    const r = await raw('/app/verify/?t=abc', { 'accept-language': 'ar-SA,ar;q=0.9' });
    assert.equal(r.s, 302); assert.equal(r.h.location, '/ar/app/verify/?t=abc');
  });
  test('methods, unknown routes, health', async () => {
    assert.equal((await client().req('GET', '/healthz')).s, 200);
    assert.equal((await client().req('GET', '/api/nothing')).s, 404);
    assert.equal((await client().req('PUT', '/api/me', {})).s, 405);
  });
});

describe('accounts and sessions', () => {
  test('register hides whether an email exists; login needs verified email', async () => {
    const c = client(), email = `dup${++uid}@example.com`, pw = 'Correct-Horse-Battery-9';
    const a = await c.req('POST', '/api/auth/register', { name: 'First', email, password: pw });
    const b = await c.req('POST', '/api/auth/register', { name: 'Second', email, password: pw });
    assert.deepEqual(a.j, b.j); assert.equal(a.s, b.s);
    assert.equal((await c.req('POST', '/api/auth/login', { email, password: pw })).j.error, 'email_not_verified');
  });
  test('password policy', async () => {
    const c = client();
    for (const [pw, code] of [['short', 'password_too_short'], ['password123', 'password_too_common'], ['aaaaaaaaaaaa', 'password_too_common'], ['johnsmith-2024', 'password_has_email']]) {
      const r = await c.req('POST', '/api/auth/register', { name: 'X Y', email: 'johnsmith@example.com', password: pw }); assert.equal(r.j.error, code);
    }
  });
  test('passwords are stored as salted scrypt hashes, never plaintext', async () => {
    const { email, password } = await signup();
    const row = await db.prepare('SELECT pw FROM users WHERE email=?').get(email);
    assert.match(row.pw, /^s1\$\d+\$/); assert.ok(!row.pw.includes(password));
  });
  test('cookie is HttpOnly + SameSite; session token is stored only as a hash', async () => {
    const { login } = await signup(); const sc = login.setCookie[0];
    assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Lax/);
    const tok = sc.split(';')[0].split('=')[1];
    assert.equal((await db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE id=?').get(tok)).c, 0);
    assert.equal((await db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE id=?').get(S.sha256(tok))).c, 1);
  });
  test('wrong password and unknown email give the same answer; lockout after repeated failures', async () => {
    const { email } = await signup(); const c = client();
    const a = await c.req('POST', '/api/auth/login', { email, password: 'wrong-wrong-wrong' });
    const b = await c.req('POST', '/api/auth/login', { email: 'ghost@example.com', password: 'wrong-wrong-wrong' });
    assert.deepEqual(a.j, b.j); assert.equal(a.s, 401);
    for (let i = 0; i < 4; i++) await c.req('POST', '/api/auth/login', { email, password: 'wrong-wrong-wrong' });
    const locked = await c.req('POST', '/api/auth/login', { email, password: 'Correct-Horse-Battery-9' });
    assert.equal(locked.s, 429); assert.ok(locked.h.get('retry-after'));
  });
  test('logout destroys the session; password reset revokes all sessions', async () => {
    const { c, email } = await signup();
    assert.ok((await c.req('GET', '/api/me')).j.user);
    await c.req('POST', '/api/auth/forgot', { email });
    const r = await client().req('POST', '/api/auth/reset', { token: token(email), password: 'Another-Strong-Pass-5' });
    assert.equal(r.s, 200); assert.equal((await c.req('GET', '/api/me')).j.user, null);
    assert.equal((await client().req('POST', '/api/auth/reset', { token: 'x'.repeat(30), password: 'Another-Strong-Pass-5' })).s, 400);
  });
});

describe('request hardening', () => {
  test('CSRF token, cross-origin and content-type checks', async () => {
    const { c } = await signup();
    assert.equal((await c.req('POST', '/api/orders', { service: 'logo_start' }, { 'x-csrf-token': 'wrong' })).j.error, 'csrf');
    assert.equal((await c.req('POST', '/api/orders', { service: 'logo_start' })).s, 201);
    assert.equal((await c.req('POST', '/api/orders', { service: 'logo_start' }, { origin: 'https://evil.example' })).j.error, 'bad_origin');
    assert.equal((await c.req('POST', '/api/orders', { service: 'logo_start' }, { 'sec-fetch-site': 'cross-site' })).j.error, 'bad_origin');
    assert.equal((await c.req('POST', '/api/leads', {}, { 'content-type': 'text/plain' })).s, 415);
  });
  test('bad JSON, arrays and oversized bodies', async () => {
    const c = client();
    assert.equal((await c.req('POST', '/api/leads', undefined, { 'content-length': '1' })).s >= 400, true);
    const r = await fetch(`${base}/api/leads`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip() }, body: '{bad' }); assert.equal(r.status, 400);
    assert.equal((await c.req('POST', '/api/leads', [1, 2])).j.error, 'invalid_json');
    assert.equal((await c.req('POST', '/api/leads', { type: 'contact', name: 'A'.repeat(40000) })).s, 413);
  });
  test('SQL injection strings are treated as plain data', async () => {
    const c = client(); const evil = "x'); DROP TABLE users;--";
    const before = (await db.prepare('SELECT COUNT(*) AS c FROM users').get()).c;
    await c.req('POST', '/api/auth/login', { email: "a@b.co' OR '1'='1", password: evil });
    const l = await c.req('POST', '/api/leads', { type: 'contact', name: evil, email: 'ok@example.com', msg: evil });
    assert.equal(l.s, 201); assert.equal((await db.prepare('SELECT msg FROM leads ORDER BY id DESC LIMIT 1').get()).msg, evil);
    assert.equal((await db.prepare('SELECT COUNT(*) AS c FROM users').get()).c, before);
  });
  test('lead form: honeypot is dropped silently, rate limit applies', async () => {
    const c = client(); const cnt = async () => (await db.prepare('SELECT COUNT(*) AS c FROM leads').get()).c, b0 = await cnt();
    assert.equal((await c.req('POST', '/api/leads', { type: 'contact', name: 'Bot', email: 'b@example.com', website: 'http://spam' })).s, 200);
    assert.equal(await cnt(), b0);
    let last; for (let i = 0; i < 7; i++) last = await c.req('POST', '/api/leads', { type: 'contact', name: 'Person', email: 'p@example.com' });
    assert.equal(last.s, 429);
  });
});

describe('authorisation', () => {
  test('clients only see their own orders (no IDOR) and cannot reach staff routes', async () => {
    const a = await signup(), b = await signup();
    const o = (await a.c.req('POST', '/api/orders', { service: 'logo_start', brief: 'mine' })).j;
    assert.equal((await b.c.req('GET', '/api/orders')).j.orders.length, 0);
    assert.equal((await a.c.req('GET', '/api/orders')).j.orders.length, 1);
    assert.equal((await b.c.req('PATCH', `/api/orders/${o.id}`, { status: 'delivered' })).s, 404); assert.equal((await b.c.req('GET', `/api/orders/${o.id}`)).s, 404);
    assert.equal((await a.c.req('PATCH', `/api/orders/${o.id}`, { status: 'delivered' })).s, 403, 'clients do not change the status');
    assert.equal((await b.c.req('DELETE', `/api/orders/${o.id}`)).s, 403);
    for (const p of ['/api/admin/users', '/api/admin/stats', '/api/admin/audit', '/api/admin/leads']) assert.equal((await b.c.req('GET', p)).s, 403);
    assert.equal((await client().req('GET', '/api/orders')).s, 401);
  });
  test('admins and masters must enable two-factor before using staff routes', async () => {
    const s = await mkStaff('admin', false);
    assert.equal((await s.c.req('GET', '/api/admin/users')).j.error, '2fa_required');
    assert.equal((await s.c.req('GET', '/api/me')).j.user.needs2fa, true);
  });
  test('two-factor: code required, replay blocked, recovery code works once', async () => {
    const s = await mkStaff('admin');
    const c = client();
    assert.equal((await c.req('POST', '/api/auth/login', { email: s.email, password: s.password })).j.error, 'code_required');
    assert.equal((await c.req('POST', '/api/auth/login', { email: s.email, password: s.password, code: '000000' })).s, 401);
    const code = S.totpNow(s.secret, 1);
    assert.equal((await c.req('POST', '/api/auth/login', { email: s.email, password: s.password, code })).s, 200);
    assert.equal((await client().req('POST', '/api/auth/login', { email: s.email, password: s.password, code })).s, 401, 'same code twice');
  });
  test('recovery codes are single-use', async () => {
    const email = `rec${++uid}@example.com`, password = 'Staff-Pass-Phrase-77';
    await db.prepare("INSERT INTO users(email,name,pw,role,status,email_ok,created) VALUES(?,?,?,'admin','active',1,1)").run(email, 'Rec', await S.hashPassword(password));
    const c = client(); await c.req('POST', '/api/auth/login', { email, password });
    const secret = (await c.req('POST', '/api/me/2fa/setup', {})).j.secret;
    const rec = (await c.req('POST', '/api/me/2fa/enable', { code: S.totpNow(secret) })).j.recovery;
    assert.equal(rec.length, 8);
    assert.equal((await client().req('POST', '/api/auth/login', { email, password, code: rec[0] })).s, 200);
    assert.equal((await client().req('POST', '/api/auth/login', { email, password, code: rec[0] })).s, 401);
  });
  test('people: a Sub-admin adds staff, only the Admin approves them or gives roles, suspend ends sessions', async () => {
    const admin = await mkStaff('admin'), master = await mkStaff('master');
    const created = await admin.c.req('POST', '/api/admin/users', { name: 'New Hire', email: `hire${++uid}@example.com` });
    assert.equal(created.s, 201); assert.equal(created.j.user.status, 'pending');
    const id = created.j.user.id, url = `/api/admin/users/${id}`;
    assert.equal((await admin.c.req('POST', '/api/admin/users', { name: 'Sneaky', email: `x${++uid}@example.com`, role: 'admin' })).s, 403);
    assert.equal((await admin.c.req('POST', '/api/admin/users', { name: 'Sneaky', email: `x${++uid}@example.com`, role: 'master' })).s, 400);
    for (const body of [{ action: 'approve' }, { action: 'activate' }, { action: 'role', role: 'admin' }, { action: 'reset' }]) assert.equal((await admin.c.req('PATCH', url, body)).s, 403, body.action);
    assert.equal((await master.c.req('PATCH', url, { action: 'approve' })).j.user.status, 'active');
    const cl = await signup(), clUrl = `/api/admin/users/${cl.login.j.user.id}`;
    assert.equal((await master.c.req('PATCH', clUrl, { action: 'role', role: 'employee' })).j.user.role, 'employee');
    assert.equal((await master.c.req('PATCH', clUrl, { action: 'role', role: 'master' })).s, 400, 'nobody is promoted to Admin from the screen');
    assert.equal((await cl.c.req('GET', '/api/me')).j.user, null, 'a new role needs a new sign-in');
    assert.equal((await admin.c.req('DELETE', url)).s, 403);
    for (const who of [admin, master]) assert.equal((await who.c.req('PATCH', `/api/admin/users/${master.id}`, { action: 'suspend' })).s, 403);
    const other = await signup();
    await admin.c.req('PATCH', `/api/admin/users/${other.login.j.user.id}`, { action: 'suspend' });
    assert.equal((await other.c.req('GET', '/api/me')).j.user, null);
    assert.equal((await master.c.req('DELETE', url)).s, 200);
    assert.ok((await master.c.req('GET', '/api/admin/audit')).j.audit.some((a) => a.action === 'user_approve'));
  });
  test('nobody can register as staff', async () => {
    for (const kind of ['employee', 'admin', 'master']) assert.equal((await client().req('POST', '/api/auth/register', { name: 'X Y', email: `k${++uid}@example.com`, password: 'Correct-Horse-Battery-9', kind })).s, 400);
  });
  test('orders: an employee opens only assigned orders, amounts need an admin, only the Admin deletes', async () => {
    const emp = await mkStaff('employee', false), other = await mkStaff('employee', false), sub = await mkStaff('admin'), master = await mkStaff('master'), cl = await signup();
    const o = (await cl.c.req('POST', '/api/orders', { service: 'full_site', brief: 'Shop' })).j, url = `/api/orders/${o.id}`;
    assert.match(o.ref, /^GZ-\d+$/);
    assert.equal((await emp.c.req('GET', url)).s, 404); assert.equal((await emp.c.req('PATCH', url, { status: 'delayed' })).s, 404);
    assert.equal((await sub.c.req('PATCH', url, { assigned_to: cl.login.j.user.id })).s, 400, 'clients cannot be given work');
    assert.equal((await sub.c.req('PATCH', url, { assigned_to: emp.id })).s, 200);
    assert.deepEqual((await emp.c.req('GET', '/api/orders')).j.orders.map((x) => x.id), [o.id]);
    assert.equal((await other.c.req('GET', '/api/orders')).j.orders.length, 0);
    assert.equal((await emp.c.req('PATCH', url, { status: 'delayed' })).s, 200);
    assert.equal((await emp.c.req('PATCH', url, { amount_usd: 1 })).s, 403); assert.equal((await emp.c.req('PATCH', url, { assigned_to: other.id })).s, 403);
    assert.equal((await emp.c.req('PATCH', url, { status: 'hacked' })).s, 400); assert.equal((await emp.c.req('DELETE', url)).s, 403); assert.equal((await sub.c.req('DELETE', url)).s, 403);
    const seen = (await emp.c.req('GET', url)).j.order; assert.equal(seen.client_email, undefined); assert.equal(seen.amount_usd, undefined);
    const st = (await master.c.req('GET', '/api/admin/stats')).j;
    assert.ok(st.delayed.some((d) => d.ref === o.ref)); assert.equal(typeof st.revenue30, 'number'); assert.equal(typeof st.newClients, 'number');
    assert.equal((await master.c.req('DELETE', url)).s, 200);
  });
  test('order messages: client and staff talk, internal notes never reach the client', async () => {
    const sub = await mkStaff('admin'), cl = await signup(), stranger = await signup();
    const o = (await cl.c.req('POST', '/api/orders', { service: 'logo_start' })).j, url = `/api/orders/${o.id}`;
    assert.equal((await cl.c.req('POST', `${url}/notes`, { body: 'Hello', internal: true })).s, 201);
    await sub.c.req('POST', `${url}/notes`, { body: 'Draft is ready' }); await sub.c.req('POST', `${url}/notes`, { body: 'Client is slow to pay', internal: true });
    assert.deepEqual((await cl.c.req('GET', url)).j.notes.map((x) => x.body), ['Hello', 'Draft is ready']);
    assert.equal((await sub.c.req('GET', url)).j.notes.length, 3);
    assert.equal((await stranger.c.req('GET', url)).s, 404); assert.equal((await stranger.c.req('POST', `${url}/notes`, { body: 'x' })).s, 404);
    assert.equal((await cl.c.req('POST', `${url}/notes`, { body: '' })).s, 400);
  });
  test('devices: list them and sign out the others', async () => {
    const u = await signup(), second = client();
    await second.req('POST', '/api/auth/login', { email: u.email, password: u.password }, { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Safari/537' });
    const list = (await u.c.req('GET', '/api/me/sessions')).j.sessions;
    assert.equal(list.length, 2); assert.ok(list.some((x) => x.device === 'Chrome on Android')); assert.equal(list.filter((x) => x.current).length, 1);
    assert.equal((await u.c.req('DELETE', '/api/me/sessions')).j.ended, 1);
    assert.equal((await second.req('GET', '/api/me')).j.user, null); assert.ok((await u.c.req('GET', '/api/me')).j.user);
  });
  test('only the master sees revenue and can edit prices; admins can close sign-up', async () => {
    const admin = await mkStaff('admin'), master = await mkStaff('master');
    assert.equal((await admin.c.req('GET', '/api/admin/stats')).j.revenue30, undefined);
    assert.equal((await admin.c.req('PATCH', '/api/admin/settings', { signup: false })).j.signup, false);
    assert.equal((await admin.c.req('PATCH', '/api/admin/settings', { prices: { logo: { amt: 1, cur: 'USD' } } })).s, 403);
    assert.equal((await master.c.req('PATCH', '/api/admin/settings', { prices: { logo: { amt: 400, cur: 'SAR' } } })).j.prices.logo.amt, 400);
    assert.equal((await master.c.req('PATCH', '/api/admin/settings', { prices: { logo: { amt: -5, cur: 'SAR' } } })).s, 400);
    assert.equal((await client().req('GET', '/api/settings')).j.signup, false);
    assert.equal((await client().req('POST', '/api/auth/register', { name: 'X Y', email: 'late@example.com', password: 'Correct-Horse-Battery-9' })).j.error, 'signup_closed');
    await master.c.req('PATCH', '/api/admin/settings', { signup: true });
  });
});

describe('first Admin and recovery', () => {
  test('the setup code works once, wrong codes fail, two-factor is then required', async () => {
    const code = process.env.ADMIN_SETUP_CODE, email = `owner${++uid}@example.com`, body = { name: 'Owner', email, password: 'My-Own-Pass-Phrase-1' };
    assert.equal((await client().req('GET', '/api/auth/setup')).j.open, true);
    assert.equal((await client().req('POST', '/api/auth/setup', { ...body, code: 'wrong' })).j.error, 'invalid_setup_code');
    assert.equal((await client().req('POST', '/api/auth/setup', { ...body, code, password: 'short' })).j.error, 'password_too_short');
    assert.equal((await client().req('POST', '/api/auth/setup', { ...body, code })).s, 200);
    assert.equal((await client().req('POST', '/api/auth/setup', { ...body, email: 'thief@example.com', code })).j.error, 'setup_closed');
    assert.equal((await client().req('GET', '/api/auth/setup')).j.open, false);
    const c = client(), l = await c.req('POST', '/api/auth/login', { email, password: body.password });
    assert.equal(l.j.user.role, 'master'); assert.equal(l.j.user.needs2fa, true);
    assert.equal((await c.req('GET', '/api/admin/users')).j.error, '2fa_required');
  });
});

describe('database', () => {
  test('a failed transaction leaves nothing behind, and parallel requests do not mix', async () => {
    const { tx } = require('../server/db');
    await assert.rejects(tx(async () => { await db.prepare("INSERT INTO settings(k,v) VALUES('t1','1')").run(); throw new Error('stop'); }), /stop/);
    assert.equal(await db.prepare("SELECT v FROM settings WHERE k='t1'").get(), undefined);
    const u = await signup(), all = await Promise.all(Array.from({ length: 12 }, () => u.c.req('POST', '/api/orders', { service: 'other' })));
    assert.equal(new Set(all.map((r) => r.j.ref)).size, 12, `unique references on ${kind}`);
  });
});

describe('content', () => {
  const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300)]).toString('base64');
  test('uploads: only real image types, size limited, stored under random names, served sandboxed', async () => {
    const dev = await signup('developer');
    const bad = (img) => dev.c.req('POST', '/api/posts', { title: 'Project', cat: 'dev', img });
    assert.equal((await bad('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).s, 400);
    assert.equal((await bad('data:image/png;base64,' + Buffer.from('<script>alert(1)</script>'.repeat(10)).toString('base64'))).s, 400);
    assert.equal((await bad('data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(1.6 * 1024 * 1024)]).toString('base64'))).s, 413);
    const ok = await bad(png); assert.equal(ok.s, 201); assert.equal(ok.j.status, 'pending');
    const files = (await db.prepare('SELECT name FROM media').all()).map((r) => r.name); assert.ok(files.length && files.every((f) => /^[a-f0-9]{32}\.(png|jpg|webp)$/.test(f)));
    const master = await mkStaff('master');
    await master.c.req('PATCH', `/api/admin/posts/${ok.j.id}`, { action: 'approve' });
    const pub = (await client().req('GET', '/api/posts')).j.posts.find((p) => p.id === ok.j.id);
    const m = await raw(pub.img); assert.equal(m.s, 200); assert.equal(m.h['content-type'], 'image/png'); assert.match(m.h['content-security-policy'], /sandbox/);
  });
  test('moderation, ratings and XSS text stays inert data', async () => {
    const dev = await signup('developer'), rater = await signup(), master = await mkStaff('master');
    const p = (await dev.c.req('POST', '/api/posts', { title: '<img src=x onerror=alert(1)>', cat: 'it' })).j;
    assert.ok(!(await client().req('GET', '/api/posts')).j.posts.some((x) => x.id === p.id), 'pending posts are not public');
    await master.c.req('PATCH', `/api/admin/posts/${p.id}`, { action: 'approve' });
    assert.equal((await dev.c.req('POST', `/api/posts/${p.id}/rate`, { v: 5 })).s, 403, 'cannot rate own work');
    assert.equal((await rater.c.req('POST', `/api/posts/${p.id}/rate`, { v: 4 })).s, 200);
    assert.equal((await rater.c.req('POST', `/api/posts/${p.id}/rate`, { v: 5 })).s, 409);
    assert.equal((await rater.c.req('POST', `/api/posts/${p.id}/rate`, { v: 9 })).s, 400);
    const r = await client().req('GET', '/api/posts');
    assert.match(r.h.get('content-type'), /application\/json/); assert.equal(r.j.posts.find((x) => x.id === p.id).rating, 4);
    assert.equal((await rater.c.req('POST', '/api/posts', { title: 'Client post', cat: 'dev' })).s, 403, 'clients cannot post');
  });
  test('reviews are moderated', async () => {
    const u = await signup(), master = await mkStaff('master');
    assert.equal((await u.c.req('POST', '/api/reviews', { rating: 5, body: 'Great work' })).s, 201);
    assert.equal((await u.c.req('POST', '/api/reviews', { rating: 5 })).s, 429);
    assert.equal((await client().req('GET', '/api/reviews')).j.reviews.length, 0);
    const id = (await master.c.req('GET', '/api/admin/reviews')).j.reviews[0].id;
    await master.c.req('PATCH', `/api/admin/reviews/${id}`, { action: 'approve' });
    assert.equal((await client().req('GET', '/api/reviews')).j.reviews[0].body, 'Great work');
  });
});

describe('privacy and analytics', () => {
  test('analytics stores no IP or cookie id, validates input', async () => {
    const c = client();
    assert.equal((await c.req('POST', '/api/e', { p: '/en/', r: 'https://www.google.com/search?q=x', l: 'en' }, { 'cf-ipcountry': 'SS' })).s, 204);
    assert.equal((await c.req('POST', '/api/e', { p: '../etc', l: 'en' })).s, 400);
    const row = await db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 1').get();
    assert.deepEqual(Object.keys(row), ['id', 'day', 'path', 'ref', 'country', 'lang', 'vid']); assert.equal(row.country, 'SS'); assert.equal(row.ref, 'www.google.com'); assert.equal(row.vid.length, 16); assert.ok(!JSON.stringify(row).includes(c.ip));
  });
  test('users can export and delete their own data', async () => {
    const u = await signup(); await u.c.req('POST', '/api/orders', { service: 'lottery' });
    const ex = await u.c.req('GET', '/api/me/export'); assert.equal(ex.j.orders.length, 1); assert.equal(ex.j.profile.email, u.email);
    assert.equal((await u.c.req('DELETE', '/api/me', { password: 'wrong-password-1' })).s, 401);
    assert.equal((await u.c.req('DELETE', '/api/me', { password: u.password })).s, 200);
    assert.equal((await db.prepare('SELECT COUNT(*) AS c FROM users WHERE email=?').get(u.email)).c, 0);
    assert.equal((await db.prepare('SELECT COUNT(*) AS c FROM orders WHERE user_id IS NULL').get()).c >= 1, true);
  });
});

describe('pricing in local currency', () => {
  const rates = Object.fromEntries(['USD', 'SAR', 'KES', 'EUR', 'SSP', 'GBP', ...Array.from({ length: 40 }, (_, i) => `X${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + ((i / 26) | 0))}`)].map((k, i) => [k, k === 'USD' ? 1 : k === 'SAR' ? 3.75 : k === 'KES' ? 129 : k === 'EUR' ? 0.92 : 2 + i]));
  const q = (cc, extra = '') => client().req('GET', `/api/pricing${extra}`, undefined, cc ? { 'cf-ipcountry': cc } : {});
  test('fresh rate, reliable currency -> local; unreliable (SSP) or stale or unknown -> dollars', async () => {
    svc._setRatesForTest(rates, 0);
    let r = (await q('KE')).j; assert.equal(r.mode, 'local'); assert.equal(r.currency, 'KES'); assert.equal(r.rate, 129);
    r = (await q('SS')).j; assert.equal(r.mode, 'usd'); assert.equal(r.reason, 'unreliable');
    r = (await q('US')).j; assert.equal(r.mode, 'usd'); assert.equal(r.currency, 'USD');
    r = (await q('DE')).j; assert.equal(r.currency, 'EUR');
    r = (await q(null, '?cur=KES')).j; assert.equal(r.mode, 'local');
    assert.equal((await q(null, '?cur=kes')).s, 400);
    svc._setRatesForTest(rates, 3 * 86400); r = (await q('KE')).j; assert.equal(r.mode, 'usd'); assert.equal(r.reason, 'unavailable');
    svc._setRatesForTest(null); r = (await q('KE')).j; assert.equal(r.mode, 'usd'); assert.equal(r.sar, 3.75);
  });
});

describe('email provider', () => {
  test('Brevo gets its own header and message shape', () => {
    const q = svc.mailRequest({ kind: 'brevo', key: 'k', from: 'Golden Zoom <a@b.example>' }, { to: 'c@d.example', subject: 'S', text: 'T' });
    assert.deepEqual(q, { headers: { 'api-key': 'k' }, body: { sender: { name: 'Golden Zoom', email: 'a@b.example' }, to: [{ email: 'c@d.example' }], subject: 'S', textContent: 'T' } });
  });
  test('signing in before confirming sends a fresh link', async () => {
    const c = client(), email = 'late@example.com', password = 'Quiet-River-4821';
    await c.req('POST', '/api/auth/register', { name: 'Late Person', email, password, phone: '+966501234567', country: 'SA' });
    const first = token(email);
    const r = await c.req('POST', '/api/auth/login', { email, password });
    assert.equal(r.s, 403);
    assert.ok(first && token(email) !== first);
  });
});
