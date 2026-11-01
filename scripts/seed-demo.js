'use strict';
// DEVELOPMENT ONLY: fills a local database with sample accounts and data so you can explore the screens.
if (process.env.NODE_ENV === 'production') { console.error('Refusing to seed demo data in production.'); process.exit(1); }
const { db, now } = require('../server/db');
const S = require('../server/security');
const svc = require('../server/services');
(async () => {
  const pw = 'Demo-Passphrase-2026', h = await S.hashPassword(pw), t = now();
  const user = (email, name, role, status = 'active', totp = false) => {
    const secret = totp ? S.totpSecret() : null;
    const r = db.prepare('INSERT INTO users(email,name,pw,role,status,email_ok,totp_secret,totp_on,created,country) VALUES(?,?,?,?,?,1,?,?,?,?)').run(email, name, h, role, status, secret, totp ? 1 : 0, t - 86400 * 20, 'SS');
    return { id: Number(r.lastInsertRowid), email, secret };
  };
  const master = user('master@demo.test', 'Demo Master', 'master', 'active', true), admin = user('admin@demo.test', 'Demo Admin', 'admin', 'active', true);
  const dev = user('dev@demo.test', 'Lead Developer', 'developer'), dev2 = user('dev2@demo.test', 'Network Engineer', 'developer');
  user('staff@demo.test', 'New Employee', 'employee', 'pending'); const client = user('client@demo.test', 'Demo Client', 'client');
  const post = (u, title, name, cat, rsum, rn) => db.prepare("INSERT INTO posts(user_id,title,author,cat,descr,status,rsum,rn,created) VALUES(?,?,?,?,?,'live',?,?,?)").run(u.id, title, name, cat, 'Sample project for the demo.', rsum, rn, t);
  post(dev, 'Online store design', 'Lead Developer', 'dev', 96, 20); post(dev, 'Mobile app prototype', 'Lead Developer', 'dev', 70, 15); post(dev2, 'Office network setup', 'Network Engineer', 'it', 37, 8);
  const order = (ref, svcName, status, usd, days) => db.prepare('INSERT INTO orders(ref,user_id,service,status,amount_usd,country,created,updated) VALUES(?,?,?,?,?,?,?,?)').run(ref, client.id, svcName, status, usd, 'SS', t - days * 86400, t - days * 86400);
  order('GZ-1001', 'full_site', 'delivered', 320, 3); order('GZ-1002', 'logo_start', 'delayed', 93.33, 5); order('GZ-1003', 'lottery', 'submitted', 5, 2); order('GZ-1004', 'university', 'delayed', 30, 9); order('GZ-1005', 'photography', 'in_progress', null, 1);
  for (let i = 0; i < 14; i++) for (let j = 0; j < 6 + ((i * 7) % 9); j++) db.prepare('INSERT INTO events(day,path,ref,country,lang,vid) VALUES(?,?,?,?,?,?)').run(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), ['/en/', '/en/packages/', '/ar/', '/en/services/', '/en/apply/'][j % 5], ['', 'www.google.com', 'www.facebook.com', 'x.com'][j % 4], ['SS', 'KE', 'SA', 'UG', 'US'][j % 5], j % 3 ? 'en' : 'ar', S.hmac(`${i}${j}`).slice(0, 16));
  db.prepare("INSERT INTO leads(type,name,email,service,msg,created) VALUES('project','Sample Lead','lead@example.com','website','Need a website for my shop',?)").run(t);
  const rates = { USD: 1, SAR: 3.75, KES: 129.2, UGX: 3700, EUR: 0.92, GBP: 0.79, AED: 3.6725, EGP: 48.5, ETB: 122, SSP: 4500 };
  for (let i = 0; i < 40; i++) rates[`Z${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + ((i / 26) | 0))}`] = 2 + i;
  db.prepare('INSERT INTO rates(id,ts,body) VALUES(1,?,?)').run(t, JSON.stringify(rates));
  console.log(JSON.stringify({ password: pw, master: { email: master.email, secret: master.secret }, admin: { email: admin.email, secret: admin.secret }, developer: dev.email, client: client.email }));
})();
