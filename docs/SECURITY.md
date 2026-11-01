# Security

## Controls in place (and how each is tested)

| Risk | Control | Test |
|---|---|---|
| Stolen password database | scrypt hashes, per-user salt, parameters stored with the hash; passwords never logged | `passwords are stored as salted scrypt hashes` |
| Guessing / credential stuffing | Per-IP and per-account rate limits, escalating lockout, identical errors for unknown account vs wrong password, equal timing | `wrong password and unknown email...`, lockout test |
| Account discovery | Registration and password reset answer the same way whether or not the email exists | `register hides whether an email exists` |
| Weak passwords | 10+ characters, common-password and email-name checks | `password policy` |
| Session theft / fixation | Random 256-bit token, stored hashed, HttpOnly + SameSite cookie (`__Host-` prefix + Secure in production), new session at every login, idle and absolute expiry (staff 30 min / 12 h), revoked on password change and suspension | cookie, logout, reset, suspend tests |
| Admin account takeover | Two-factor (TOTP) **required** for Admin and Master; replay-proof; single-use recovery codes | three 2FA tests |
| Cross-site request forgery | Per-session token on every state change, Origin and Sec-Fetch-Site checks, JSON-only bodies, no CORS | `CSRF token, cross-origin...` |
| Broken access control / IDOR | Every route checks role **and** record ownership on the server; Admin cannot approve, delete or promote to Admin; Master cannot be suspended or deleted | authorisation tests |
| SQL injection | Prepared statements only | `SQL injection strings are treated as plain data` |
| Cross-site scripting | Strict CSP (`script-src 'self'`, no inline script or style), the interface builds screens with `textContent`, never `innerHTML` with user data | CSP header test; browser run showed no CSP violations |
| Malicious uploads | Only JPG/PNG/WebP by file signature, 1.5 MB cap, random file names, no SVG, served with `nosniff` and a sandbox CSP | upload test |
| Path traversal | Normalised paths, strict file-name pattern for uploads | `path traversal...` |
| Abuse of forms | Honeypot field, per-IP limits, validation of every field | lead tests |
| Information leaks | No `X-Powered-By` or version headers, generic errors with a reference id, stack traces only in server logs | header test |
| Clickjacking, sniffing, referrer leaks | `frame-ancestors 'none'`, `nosniff`, `strict-origin-when-cross-origin`, restrictive Permissions-Policy, COOP/CORP | header test |
| Transport | HSTS (2 years, preload) in production; the app refuses to start in production without `https` and a strong `APP_SECRET` | config |
| Accountability | Audit log of every privileged action (who, what, when, hashed IP) | `account approval chain` |
| Privacy | No raw IP in analytics or logs (salted daily hash), analytics only after consent, automatic deletion after 400 days, user data export and account deletion | privacy tests |
| Supply chain | **Zero npm dependencies**; no third-party scripts, fonts or trackers on the pages | n/a |

Run `npm test` at any time: 28 tests, about 15 seconds.

## What this does NOT cover yet (be clear-eyed)

1. **Independent penetration test.** The tests above are ours. Before you handle real payments or large volumes of personal data, pay an independent security firm to test the deployed site. This is what turns "we believe it is secure" into evidence you can show clients.
2. **Email delivery** needs your provider (see `.env.example`). Until configured, registration returns "mail not configured" in production.
3. **Payments.** Not implemented. When you add a card processor, use its hosted checkout so card data never touches your server.
4. **Image metadata** (EXIF location) is not stripped from uploads. For a public launch, process uploads with an image library or moderate them (they are already admin-reviewed before publishing).
5. **Per-process rate limits.** Fine for one server; use the CDN's rate limiting (recommended anyway) when you run several.
6. **Host hardening** is yours: OS updates, firewall that only accepts the CDN, backups, secret storage. See `DEPLOY.md`.
7. Node's built-in SQLite module is marked experimental. It is stable in practice and covered by the tests; pin your Node version and re-run `npm test` before upgrading.

## Operating it safely

* Keep `APP_SECRET` and the email key in your host's secret store, never in the code. Rotate if exposed (rotating `APP_SECRET` only invalidates analytics hashes; sessions remain valid).
* Back up `DATA_DIR` nightly and test a restore every quarter.
* Review the audit log (Console, Master Admin) weekly. Remove staff accounts the same day they leave.
* Update Node.js promptly when security releases are announced.
* Reports from researchers arrive at the address in `security.txt` (set in `site/config.json`). Acknowledge within three business days.
