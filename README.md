# Golden Zoom

Website and work platform for Golden Zoom, a design, web and photography studio. English and Arabic.

![Home page](docs/screens/home.jpg)

Live site: https://golden-zoom-app.onrender.com

## What it does

* **Public site:** services, packages with prices in the visitor's currency, project request form, community projects.
* **One sign-in, five roles.** Everyone signs in on the same page. The server decides what opens.

| Role | Can do |
|---|---|
| Admin | Everything: people and roles, prices, revenue, activity log, deleting |
| Sub-admin | Orders, requests, clients, staff and content. No prices, revenue, log or deleting |
| Employee | Only the orders assigned to them |
| Developer | Own posts in Explore, own orders |
| Client | Own orders and messages |

* **Orders:** assign to staff, change status, message the client, keep team-only notes.
* **Security:** two-step sign-in required for admins, hashed passwords, lockout, audit log, strict content security policy. See `docs/SECURITY.md`.

![Dashboard](docs/screens/dashboard.jpg)

## Built with

Node.js (its own HTTP server, no framework), PostgreSQL, plain JavaScript and CSS. One dependency: `pg`.
Pages are rendered at build time, so visitors get finished HTML.

## Run it on your computer

```bash
npm install
npm run build
npm run dev          # http://localhost:8080, data in a local file
npm run seed-demo    # optional: sample accounts for every role (prints how to sign in)
npm test
```

Set `DATABASE_URL` to run against PostgreSQL. The same tests run on both.

## Put it online

See `docs/DEPLOY.md`.

## Where things are

| Path | Purpose |
|---|---|
| `server/api.js` | Every API route and the access rules |
| `server/db.js` | Database access and schema migrations |
| `server/security.js` | Passwords, tokens, two-step codes, rate limits, validation |
| `site/pages/` | Page text in English; Arabic is in `site/i18n/ar.json` |
| `site/assets/dash.js` | The dashboard for all roles |
| `site/config.json` | Company name, contact email, social links |
| `test/` | Automated tests |
