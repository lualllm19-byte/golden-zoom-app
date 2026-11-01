'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const cfg = require('./config');
const scrypt = promisify(crypto.scrypt);

class HttpError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; }
}

/* ---------- passwords (scrypt, per-user salt, parameters stored with the hash) ---------- */
const scryptOpts = (N) => ({ N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64, scryptOpts(cfg.scryptN));
  return `s1$${cfg.scryptN}$${salt.toString('base64')}$${key.toString('base64')}`;
}
async function verifyPassword(pw, stored) {
  const [v, n, salt, key] = String(stored).split('$');
  if (v !== 's1') return false;
  const want = Buffer.from(key, 'base64');
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), want.length, scryptOpts(Number(n)));
  return crypto.timingSafeEqual(got, want);
}
// Used to spend the same time when the account does not exist (prevents account discovery by timing).
const DUMMY = hashPassword(crypto.randomBytes(12).toString('hex'));
const dummyVerify = async (pw) => { await verifyPassword(pw, await DUMMY); };

const COMMON = new Set(['password123', '1234567890', 'qwertyuiop', 'iloveyou12', 'password1234', 'letmein1234', 'welcome1234', 'admin12345', 'goldenzoom1', 'southsudan1']);
function checkPassword(pw, email = '') {
  if (typeof pw !== 'string' || pw.length < 10) throw new HttpError(400, 'password_too_short');
  if (pw.length > 200) throw new HttpError(400, 'password_too_long');
  const low = pw.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(pw)) throw new HttpError(400, 'password_too_common');
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) throw new HttpError(400, 'password_has_email');
}

/* ---------- tokens ---------- */
const newToken = (n = 32) => crypto.randomBytes(n).toString('base64url');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (s) => crypto.createHmac('sha256', cfg.secret).update(s).digest('hex');
const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const day = () => new Date().toISOString().slice(0, 10);
// Visitor and client addresses are never stored; only a salted, daily-rotating hash.
const ipHash = (ip, extra = '') => hmac(`${day()}|${ip}|${extra}`).slice(0, 16);

/* ---------- TOTP (RFC 6238) ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function b32dec(s) {
  let bits = 0, val = 0; const out = [];
  for (const c of s.replace(/=+$/, '').toUpperCase()) {
    const i = B32.indexOf(c); if (i < 0) continue;
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
function hotp(key, counter) {
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(b).digest();
  const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0');
}
const totpSecret = () => b32enc(crypto.randomBytes(20));
const totpNow = (secret, offset = 0) => hotp(b32dec(secret), Math.floor(Date.now() / 30000) + offset);
// Returns the matched time-step (so it cannot be replayed) or 0.
function totpVerify(secret, code, lastStep = 0) {
  if (!/^\d{6}$/.test(String(code))) return 0;
  const key = b32dec(secret), step = Math.floor(Date.now() / 30000);
  for (let d = -1; d <= 1; d++) if (step + d > lastStep && same(hotp(key, step + d), code)) return step + d;
  return 0;
}
const totpUri = (secret, email) => `otpauth://totp/Golden%20Zoom:${encodeURIComponent(email)}?secret=${secret}&issuer=Golden%20Zoom&digits=6&period=30`;

/* ---------- rate limiting (per process; put a CDN/WAF in front for multi-instance) ---------- */
class Limiter {
  constructor(max, ms) { this.max = max; this.ms = ms; this.m = new Map(); }
  hit(k) {
    const n = Date.now();
    let e = this.m.get(k);
    if (!e || e.t < n) { e = { c: 0, t: n + this.ms }; this.m.set(k, e); }
    e.c++;
    if (this.m.size > 50000) this.sweep(true);
    return { ok: e.c <= this.max, retry: Math.max(1, Math.ceil((e.t - n) / 1000)) };
  }
  sweep(force) { const n = Date.now(); for (const [k, e] of this.m) if (e.t < n) this.m.delete(k); if (force && this.m.size > 50000) this.m.clear(); }
}
const limiters = { auth: new Limiter(20, 15 * 60e3), login: new Limiter(8, 15 * 60e3), api: new Limiter(300, 60e3), write: new Limiter(60, 60e3), lead: new Limiter(6, 3600e3), ev: new Limiter(120, 60e3), mail: new Limiter(5, 3600e3) };
setInterval(() => Object.values(limiters).forEach((l) => l.sweep()), 60e3).unref();

/* ---------- validation ---------- */
const bad = (f) => new HttpError(400, `invalid_${f}`);
const v = {
  str(x, f, min, max, { allowEmpty = false } = {}) {
    if (x === undefined || x === null || x === '') { if (allowEmpty) return ''; throw bad(f); }
    if (typeof x !== 'string') throw bad(f);
    const s = x.normalize('NFC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    if (s.length < min || s.length > max) throw bad(f);
    return s;
  },
  email(x) {
    const s = v.str(x, 'email', 5, 254).toLowerCase();
    if (!/^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i.test(s)) throw bad('email');
    return s;
  },
  oneOf(x, f, opts) { if (!opts.includes(x)) throw bad(f); return x; },
  int(x, f, min, max) { if (!Number.isInteger(x) || x < min || x > max) throw bad(f); return x; },
  cc(x) { if (x === undefined || x === '' || x === null) return null; if (typeof x !== 'string' || !/^[A-Za-z]{2}$/.test(x)) throw bad('country'); return x.toUpperCase(); },
  phone(x) { if (x === undefined || x === '' || x === null) return null; const s = v.str(x, 'phone', 5, 24); if (!/^[+\d][\d\s().-]{4,23}$/.test(s)) throw bad('phone'); return s; },
};

module.exports = { HttpError, hashPassword, verifyPassword, dummyVerify, checkPassword, newToken, sha256, hmac, same, ipHash, day, totpSecret, totpNow, totpVerify, totpUri, limiters, v };
