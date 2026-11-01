# Golden Zoom

Website and platform for Golden Zoom: pre-built English and Arabic pages, a secure API, accounts and roles,
orders, Explore, reviews, analytics, an admin console, prices in the visitor's local currency, and a chatbot.

It has **no runtime dependencies**: only Node.js (22.5 or newer). No packages to install, so nothing to hijack.

## Run it locally

```bash
npm run build                      # pre-render the pages into dist/
NODE_ENV=development npm run dev   # http://localhost:8080
npm run seed-demo                  # optional: demo accounts and data (development only)
npm test                           # 28 automated security and behaviour tests
```

First real account (Master Admin):

```bash
npm run create-master -- owner@your-domain.example "Your Name"
```
It prints a random password once. Sign in at `/en/app/login/`; two-factor setup is required before any admin screen opens.

## What is where

| Path | Purpose |
|---|---|
| `site/pages/*.html` | Page content (English). Arabic comes from `site/i18n/ar.json` at build time |
| `site/pages/meta.json` | Titles and descriptions for search engines, both languages |
| `site/config.json` | Company name, address, emails, social links. **Fill in before launch** |
| `site/assets/` | CSS, JavaScript, images. Fingerprinted and pre-compressed by the build |
| `server/` | The server: API, security, database, static file serving |
| `test/` | Automated tests |
| `docs/` | Architecture, security, deployment, legal review, launch checklist |

## Everyday tasks

* **Change text or prices shown in pages:** edit `site/pages/*.html` or `ar.json`, then `npm run build`.
* **Change prices live:** Admin Console > Services and pricing (Master Admin). No rebuild needed.
* **Turn effects or the chatbot off for everyone:** Admin Console > Site features.
* **Add a language:** copy `ar.json`, add it to `LANGS` in `site/build.js`.

Read `docs/LAUNCH-CHECKLIST.md` before going live.
