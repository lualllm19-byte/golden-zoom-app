'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const e = process.env;
const prod = e.NODE_ENV === 'production';
const onRender = Boolean(e.RENDER); // set by Render on every service
const root = path.resolve(__dirname, '..');
const list = (s, d) => new Set((s || d).split(',').map((x) => x.trim().toUpperCase()).filter(Boolean));

const brevoKey = (e.BREVO_API_KEY || '').trim();

const cfg = Object.freeze({
  prod,
  root,
  port: Number(e.PORT) || 8080,
  host: e.HOST || '0.0.0.0',
  dataDir: path.resolve(e.DATA_DIR || path.join(root, 'data')),
  distDir: path.resolve(e.DIST_DIR || path.join(root, 'dist')),
  databaseUrl: e.DATABASE_URL || '',
  dbPool: Number(e.DB_POOL) || 5,
  setupCode: e.ADMIN_SETUP_CODE || '', // one-time code to create the first Admin or recover it (see docs/DEPLOY.md)
  baseUrl: (e.BASE_URL || e.RENDER_EXTERNAL_URL || 'http://localhost:8080').replace(/\/+$/, ''),
  secret: e.APP_SECRET || (prod ? '' : crypto.randomBytes(32).toString('hex')),
  trustProxy: e.TRUST_PROXY ? e.TRUST_PROXY === '1' : onRender,
  ipHeader: (e.IP_HEADER || (onRender ? 'cf-connecting-ip' : 'x-forwarded-for')).toLowerCase(),
  countryHeader: (e.COUNTRY_HEADER || 'cf-ipcountry').toLowerCase(),
  cookieSecure: prod || e.COOKIE_SECURE === '1',
  ratesUrl: e.RATES_URL || 'https://open.er-api.com/v6/latest/USD',
  disableRatesFetch: e.DISABLE_RATES_FETCH === '1',
  unreliable: list(e.UNRELIABLE_CURRENCIES, 'SSP,SDG,SYP,LBP,VES,ZWL,YER,CUP,IRR,ARS'),
  // Brevo needs only BREVO_API_KEY. MAIL_API_URL is for any other provider that accepts { from, to, subject, text } with a bearer key.
  mail: {
    kind: brevoKey ? 'brevo' : 'json',
    url: brevoKey ? (e.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email') : (e.MAIL_API_URL || ''),
    key: brevoKey || e.MAIL_API_KEY || '',
    from: e.MAIL_FROM || `Golden Zoom <${require('../site/config.json').contactEmail}>`,
  },
  scryptN: Number(e.SCRYPT_N) || 32768,
});

if (prod && cfg.secret.length < 32) throw new Error('APP_SECRET must be set (32+ characters) in production');
if (prod && !/^https:\/\//.test(cfg.baseUrl)) throw new Error('BASE_URL must start with https:// in production');
module.exports = cfg;
