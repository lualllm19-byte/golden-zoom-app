'use strict';
// DEVELOPMENT ONLY: fills a local database with sample accounts and data so you can explore every role.
if (process.env.NODE_ENV === 'production') { console.error('Refusing to seed demo data in production.'); process.exit(1); }
const { db, now, ready, close } = require('../server/db');
const S = require('../server/security');
(async () => {
  await ready;
  const pw = 'Demo-Passphrase-2026', h = await S.hashPassword(pw), t = now(), day = 86400;
  const user = async (email, name, role, status = 'active', totp = false) => {
    const secret = totp ? S.totpSecret() : null;
    const r = await db.prepare('INSERT INTO users(email,name,pw,role,status,email_ok,totp_secret,totp_on,created,country) VALUES(?,?,?,?,?,1,?,?,?,?) RETURNING id').get(email, name, h, role, status, secret, totp ? 1 : 0, t - day * 20, 'SS');
    return { id: r.id, email, name, secret };
  };
  const admin = await user('admin@demo.test', 'Demo Admin', 'master', 'active', true), sub = await user('subadmin@demo.test', 'Demo Sub-admin', 'admin', 'active', true);
  const emp = await user('employee@demo.test', 'Demo Employee', 'employee'), dev = await user('developer@demo.test', 'Demo Developer', 'developer'), client = await user('client@demo.test', 'Demo Client', 'client');
  await user('waiting@demo.test', 'New Employee', 'employee', 'pending');
  const order = async (n, service, status, amount, days, who, brief) => (await db.prepare('INSERT INTO orders(ref,user_id,service,brief,status,amount_usd,country,assigned_to,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING id').get(`GZ-${1000 + n}`, client.id, service, brief, status, amount, 'SS', who, t - (days + 4) * day, t - days * day)).id;
  await order(1, 'full_site', 'delivered', 320, 3, emp.id, 'Website and logo for a restaurant.');
  await order(2, 'logo_start', 'delayed', 93.33, 5, emp.id, 'Logo for a barber shop.');
  await order(3, 'online_store', 'new', null, 1, null, 'Shop with about 40 products.');
  const o = await order(4, 'menus_flyers', 'draft_sent', 60, 0, emp.id, 'Menu for a cafe, Arabic and English, 8 pages.');
  const note = (u, staff, internal, body) => db.prepare('INSERT INTO order_notes(order_id,user_id,author,staff,internal,body,created) VALUES(?,?,?,?,?,?,?)').run(o, u.id, u.name, staff, internal, body, t);
  await note(client, 0, 0, 'Can the Arabic side come first?'); await note(emp, 1, 0, 'Yes. The new draft has Arabic first.'); await note(sub, 1, 1, 'Check the prices with the client before printing.');
  await db.prepare("INSERT INTO posts(user_id,title,author,cat,descr,status,rsum,rn,created) VALUES(?,?,?,'dev',?,'pending',0,0,?)").run(dev.id, 'Clinic booking website', dev.name, 'Sample project for the demo.', t);
  await db.prepare("INSERT INTO leads(type,name,email,service,msg,created) VALUES('project','Sample Visitor','visitor@example.com','website','Need a website for my shop.',?)").run(t);
  await db.prepare('INSERT INTO reviews(user_id,author,rating,body,created) VALUES(?,?,?,?,?)').run(client.id, 'Demo', 5, 'Sample review.', t);
  for (let i = 0; i < 14; i++) for (let j = 0; j < 6 + ((i * 7) % 9); j++) await db.prepare('INSERT INTO events(day,path,ref,country,lang,vid) VALUES(?,?,?,?,?,?)').run(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), '/en/', '', ['SS', 'KE', 'SA', 'UG'][j % 4], 'en', `${i}${j}`);
  console.log(JSON.stringify({ password: pw, admin: { email: admin.email, secret: admin.secret }, subadmin: { email: sub.email, secret: sub.secret }, employee: emp.email, developer: dev.email, client: client.email }));
  await close();
})();
