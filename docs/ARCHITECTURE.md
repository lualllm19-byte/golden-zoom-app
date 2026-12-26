# Architecture

```
Browser -> Render / CDN (HTTPS) -> Node server -> PostgreSQL
                                     |- finished pages, images, fonts (from dist/)
                                     |- /api/*  JSON
```

* **Pages** are rendered once at build time by `site/build.js`, in English and Arabic. Assets get a fingerprint in their name and are cached for a year.
* **API:** `server/api.js` lists every route. Each route checks the role and, for single records, who they belong to. Someone else's order answers "not found", so ids cannot be probed.
* **Database:** `server/db.js`. PostgreSQL when `DATABASE_URL` is set, otherwise a local SQLite file for development. The same SQL runs on both, always with parameters. Schema changes are numbered migrations that run once, at start.
* **Images** are stored in the database, because free servers delete their disk at every restart.
* **Prices** are kept in SAR or USD. Local currency is shown only when the exchange rate is under 48 hours old and the currency is stable; otherwise people see the real price.

## Growing

The server keeps no data of its own except rate-limit counters, so several copies can run side by side. Then move rate limiting to the CDN or Redis, and large image libraries to object storage.
