# Architecture

```
Visitor -> CDN (cache, TLS, WAF, country header) -> Node server -> SQLite file (+ uploads folder)
                 |                                       |
        static pages, images, CSS/JS             /api/*  (JSON, never cached)
        cached at the edge for a year/5 min
```

## Why it is light and fast

* **Static generation.** Every page is rendered once at build time (36 pages: 18 x English/Arabic). The server never renders HTML per request. The browser only runs JavaScript for the parts that are truly dynamic.
* **First view is about 60 KB** on the wire: HTML 2.4 KB, CSS 6 KB, JavaScript 15 KB (Brotli), hero photo 31 KB (AVIF, 95% smaller than the original). No fonts, trackers or third-party scripts are loaded.
* **Caching.** Assets are fingerprinted (`app.<hash>.js`) and cached for a year. HTML is cached 5 minutes at the CDN with stale-while-revalidate, so a traffic spike is absorbed by the CDN, not your server. API responses are `no-store` except public lists (60 s).
* **Pre-compression.** Brotli and gzip files are created at build time; the server just sends them (no CPU spent compressing).
* **Efficient effects.** The 3D shapes are a 3 KB hand-written WebGL file, loaded only on capable desktops, drawing only while the mouse moves (max 30 fps) and never in a hidden tab. Idle page = zero draw calls (verified). Ripples and tilt are event-driven CSS. Visitors with reduced-motion, low memory or data-saver get the light version automatically, and anyone can switch effects off in the footer.
* `content-visibility:auto` on below-the-fold sections, `fetchpriority=high` on the hero image, explicit image sizes (no layout shift).

## Data

SQLite (WAL mode) in `DATA_DIR`. Tables: users, sessions, orders, posts, reviews, leads, events (analytics), audit, settings, rates. Passwords, session tokens and one-time tokens are stored only as hashes.

## Currency

Prices are stored in their base currency (SAR or USD). `/api/pricing` decides what to show using the visitor's country (CDN header) or their manual choice:

1. Rate table is refreshed every 6 h from the configured provider and validated (shape, positive numbers, SAR peg sanity check).
2. Local currency is shown only if the rate is **fresh (under 48 h)** and the currency is **not on the unreliable list** (default includes SSP, SDG, SYP, LBP, VES, ZWL, YER, CUP, IRR, ARS). Otherwise prices are shown in **US dollars**, with an explanation.
3. The final price is always confirmed in USD (stated on the page and in the Terms).

## Scaling plan

| Stage | Setup | Handles |
|---|---|---|
| 1. Launch | One small server + CDN + nightly backup | Tens of thousands of visitors per day (the CDN serves pages; the server only answers API calls) |
| 2. Growth | Managed PostgreSQL, uploads in object storage (S3/R2), 2+ app instances behind a load balancer with **auto-scaling** | Sudden spikes, zero-downtime updates |

Stage 2 is a defined piece of work, not a rewrite: the app is stateless apart from the database and uploads folder, but SQL calls currently use SQLite's synchronous API and the rate limiter is per process (use the CDN's rate limiting or Redis across instances). Plan roughly one to two weeks for a developer.
