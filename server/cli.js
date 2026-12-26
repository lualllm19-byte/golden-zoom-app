'use strict';
// Usage: npm run create-admin -- owner@example.com "Full Name"
// Creates the first Admin with a random password that is printed once. Two-factor setup is forced at first sign-in.
const crypto = require('node:crypto');
const { db, now, ready, close } = require('./db');
const S = require('./security');

async function main() {
  const [, , cmd, emailArg, ...nameParts] = process.argv;
  if (cmd !== 'create-admin' || !emailArg) { console.error('Usage: npm run create-admin -- owner@example.com "Full Name"'); process.exit(1); }
  const email = S.v.email(emailArg);
  const name = S.v.str(nameParts.join(' ') || 'Admin', 'name', 2, 80);
  await ready;
  if (await db.prepare('SELECT 1 AS ok FROM users WHERE email=?').get(email)) { console.error('That email already has an account.'); process.exit(1); }
  const password = crypto.randomBytes(15).toString('base64url');
  await db.prepare("INSERT INTO users(email,name,pw,role,status,email_ok,created) VALUES(?,?,?,'master','active',1,?)").run(email, name, await S.hashPassword(password), now());
  console.log(`\nAdmin created.\n  Email:    ${email}\n  Password: ${password}\n\nSign in at /app/login/, then set up two-factor authentication (required) and change this password.\n`);
  await close();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
