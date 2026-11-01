'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const cfg = require('./config');

fs.mkdirSync(path.join(cfg.dataDir, 'uploads'), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(process.env.DB_FILE || path.join(cfg.dataDir, 'app.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;');

if (db.prepare('PRAGMA user_version').get().user_version < 1) {
  db.exec(`
  CREATE TABLE users(
    id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, phone TEXT, country TEXT,
    pw TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN('client','developer','employee','admin','master')),
    status TEXT NOT NULL CHECK(status IN('pending','active','suspended')), email_ok INTEGER NOT NULL DEFAULT 0,
    totp_secret TEXT, totp_on INTEGER NOT NULL DEFAULT 0, totp_last INTEGER NOT NULL DEFAULT 0,
    fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, last_login INTEGER);
  CREATE TABLE sessions(id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf TEXT NOT NULL, created INTEGER NOT NULL, last_seen INTEGER NOT NULL, expires INTEGER NOT NULL);
  CREATE INDEX sessions_user ON sessions(user_id);
  CREATE TABLE recovery(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, code TEXT NOT NULL, PRIMARY KEY(user_id,code));
  CREATE TABLE tokens(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE orders(id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    service TEXT NOT NULL, brief TEXT, country TEXT, status TEXT NOT NULL DEFAULT 'new', amount_usd REAL, utm TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL);
  CREATE TABLE posts(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, author TEXT NOT NULL,
    cat TEXT NOT NULL, descr TEXT, img TEXT, status TEXT NOT NULL DEFAULT 'pending', rsum REAL NOT NULL DEFAULT 0, rn INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
  CREATE TABLE post_ratings(post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, v INTEGER NOT NULL, PRIMARY KEY(post_id,user_id));
  CREATE TABLE reviews(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, author TEXT NOT NULL, rating INTEGER NOT NULL,
    body TEXT, status TEXT NOT NULL DEFAULT 'pending', created INTEGER NOT NULL);
  CREATE TABLE leads(id INTEGER PRIMARY KEY, type TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, country TEXT, service TEXT, msg TEXT,
    utm TEXT, status TEXT NOT NULL DEFAULT 'new', created INTEGER NOT NULL);
  CREATE TABLE events(id INTEGER PRIMARY KEY, day TEXT NOT NULL, path TEXT NOT NULL, ref TEXT, country TEXT, lang TEXT, vid TEXT);
  CREATE INDEX events_day ON events(day);
  CREATE TABLE audit(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, actor TEXT, action TEXT NOT NULL, target TEXT, ip TEXT, detail TEXT);
  CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT NOT NULL);
  CREATE TABLE rates(id INTEGER PRIMARY KEY CHECK(id=1), ts INTEGER NOT NULL, body TEXT NOT NULL);
  PRAGMA user_version=1;`);
}

const now = () => Math.floor(Date.now() / 1000);
const tx = (fn) => {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
};
module.exports = { db, now, tx };
