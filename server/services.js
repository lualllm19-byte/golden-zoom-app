'use strict';
const cfg = require('./config');
const { db, now } = require('./db');
const { currencyFor } = require('./countries');

/* ---------- mail (HTTP API provider; logs to an in-memory outbox outside production) ---------- */
const outbox = [];
// Shapes one message for the provider in use.
function mailRequest(m, { to, subject, text }) {
  if (m.kind !== 'brevo') return { headers: { Authorization: `Bearer ${m.key}` }, body: { from: m.from, to, subject, text } };
  const p = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(m.from);
  return { headers: { 'api-key': m.key }, body: { sender: p ? { name: p[1] || 'Golden Zoom', email: p[2] } : { name: 'Golden Zoom', email: m.from.trim() }, to: [{ email: to }], subject, textContent: text } };
}
async function sendMail({ to, subject, text }) {
  if (cfg.mail.url) {
    try {
      const q = mailRequest(cfg.mail, { to, subject, text });
      const r = await fetch(cfg.mail.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...q.headers },
        body: JSON.stringify(q.body),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) console.error(JSON.stringify({ t: new Date().toISOString(), mail: 'refused', s: r.status })); // status only: no address, no key
      return r.ok;
    } catch { console.error(JSON.stringify({ t: new Date().toISOString(), mail: 'unreachable' })); return false; }
  }
  if (!cfg.prod) { outbox.push({ to, subject, text }); return true; }
  return false;
}
const mailEnabled = () => Boolean(cfg.mail.url) || !cfg.prod;

/* ---------- exchange rates ---------- */
const STALE_AFTER = 48 * 3600;
let cache = null;
async function loadRates() {
  const row = await db.prepare('SELECT ts, body FROM rates WHERE id=1').get();
  if (row) { try { cache = { ts: row.ts, rates: JSON.parse(row.body) }; } catch { cache = null; } }
}

function cleanRates(j) {
  const r = j && (j.rates || j.conversion_rates);
  if (!r || typeof r !== 'object' || (j.result && j.result !== 'success') || Number(r.USD) !== 1) return null;
  const out = {};
  for (const [k, val] of Object.entries(r)) if (/^[A-Z]{3}$/.test(k) && Number.isFinite(val) && val > 0) out[k] = val;
  return Object.keys(out).length >= 30 ? out : null;
}
async function refreshRates() {
  if (cfg.disableRatesFetch) return false;
  try {
    const res = await fetch(cfg.ratesUrl, { signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' } });
    if (!res.ok) return false;
    const text = await res.text();
    if (text.length > 2e6) return false;
    const rates = cleanRates(JSON.parse(text));
    if (!rates) return false;
    // SAR is pegged to USD; a big jump means bad upstream data, so keep the previous table.
    if (cache && cache.rates.SAR && rates.SAR && Math.abs(rates.SAR / cache.rates.SAR - 1) > 0.1) return false;
    cache = { ts: now(), rates };
    await db.prepare('INSERT INTO rates(id,ts,body) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET ts=excluded.ts, body=excluded.body').run(cache.ts, JSON.stringify(rates));
    return true;
  } catch { return false; }
}
if (!cfg.disableRatesFetch) {
  setTimeout(() => { if (!cache || now() - cache.ts > 6 * 3600) refreshRates(); }, 2000).unref();
  setInterval(refreshRates, 6 * 3600e3).unref();
}

// Decide how to show prices. Local currency is shown only when the rate is fresh and the currency is trustworthy;
// otherwise we show US dollars (the pricing base).
function quote(country, wanted) {
  const age = cache ? now() - cache.ts : Infinity;
  const fresh = age <= STALE_AFTER;
  const cur = wanted || currencyFor(country) || 'USD';
  const base = { base: 'USD', country: country || null, sar: (fresh && cache.rates.SAR) || 3.75, asOf: cache ? cache.ts : null, source: 'ExchangeRate-API' };
  if (cur === 'USD') return { ...base, mode: 'usd', currency: 'USD', rate: 1, reason: 'base' };
  if (cfg.unreliable.has(cur)) return { ...base, mode: 'usd', currency: 'USD', rate: 1, reason: 'unreliable', wanted: cur };
  if (!fresh || !cache.rates[cur]) return { ...base, mode: 'usd', currency: 'USD', rate: 1, reason: 'unavailable', wanted: cur };
  return { ...base, mode: 'local', currency: cur, rate: cache.rates[cur] };
}
const _setRatesForTest = (rates, ageSeconds = 0) => { cache = rates ? { ts: now() - ageSeconds, rates } : null; };

module.exports = { sendMail, mailRequest, mailEnabled, outbox, loadRates, refreshRates, quote, _setRatesForTest };
