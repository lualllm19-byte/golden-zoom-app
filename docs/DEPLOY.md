# Deploying

## 1. Prepare

1. Buy the domain and put DNS on a CDN (Cloudflare's free plan is enough to start).
2. Fill `site/config.json` (company legal name, address, emails, social links) and finish the legal review (`LEGAL-REVIEW.md`).
3. Create an email sending account (any provider with a JSON HTTP API). Add SPF, DKIM and DMARC records for your domain.
4. Copy `.env.example` to `.env` and fill it in. Generate `APP_SECRET` with the command shown there.

## 2. Build and run (one server)

```bash
BASE_URL=https://www.your-domain.example NODE_ENV=production npm run build   # fails if company details are still placeholders
docker compose up -d --build                                                  # app + automatic HTTPS
docker compose exec app node server/cli.js create-master owner@your-domain.example "Your Name"
```
Any host that runs Docker works (a small VPS is enough to launch). Without Docker: `NODE_ENV=production npm start` behind a TLS-terminating proxy.

## 3. CDN settings (this is what handles traffic spikes and speed worldwide)

* SSL mode **Full (strict)**, Always Use HTTPS, minimum TLS 1.2, Brotli on.
* **Cache rules:** cache `/assets/*` for one year (edge and browser); cache `/en/*` and `/ar/*` HTML but **bypass** `/api/*` and `/*/app/*`; keep "respect origin cache headers" on.
* **Security:** turn on managed WAF rules and Bot Fight Mode. Add a rate-limit rule: `/api/auth/*` max 20 requests per minute per IP.
* Firewall the server so it only accepts traffic from the CDN's IP ranges, then keep `TRUST_PROXY=1`, `IP_HEADER=cf-connecting-ip`, `COUNTRY_HEADER=cf-ipcountry`. (Never set `TRUST_PROXY=1` if the server is reachable directly: visitors could fake their IP.)
* The CDN's country header powers local-currency pricing and the country analytics.

## 4. Auto-scaling

Stage 1 (launch): one instance. The CDN serves almost every page view, so traffic spikes do not reach the server.
Stage 2 (growth): see `ARCHITECTURE.md`. Move to managed PostgreSQL and object storage, then run 2+ instances on a platform with auto-scaling (Cloud Run, Fly.io, AWS ECS/Fargate, Kubernetes): scale on CPU or concurrent requests, minimum 2 instances, health check `/healthz`.

## 5. Backups and monitoring

* Nightly: `sqlite3 /data/app.db ".backup /backup/app-$(date +%F).db"` (or continuous replication with Litestream) plus copy of `/data/uploads`, stored off the server. Test restores.
* Uptime monitor on `https://www.your-domain.example/healthz` with alerts to your phone.
* Logs are JSON lines on stdout (no IPs, no query strings): ship them to your host's log service.

## 6. Get found (marketing and analytics)

* Submit `https://www.your-domain.example/sitemap.xml` to **Google Search Console** and **Bing Webmaster Tools**. Each page already has titles, descriptions, canonical links, English/Arabic `hreflang`, social-share image and structured data naming South Sudan as the area served.
* Create a **Google Business Profile** (Juba or your city), and consistent profiles on Facebook, Instagram, TikTok and X. Put their links in `site/config.json` and rebuild.
* Use campaign links such as `?utm_source=facebook&utm_medium=post&utm_campaign=launch`. The source is saved with every request form and order, so the **Analytics** screen and the Requests table show which campaign brought paying clients.
* Built-in analytics shows visits, countries, languages, top pages and referrers, without cookies or raw IP, only after a visitor consents. If you also want Google Analytics or Plausible, load it only after consent and add its domain to the CSP in `server/index.js`.

## 7. Updating

Edit, `npm test`, `npm run build`, redeploy. Static pages and fingerprinted assets mean visitors get the new version immediately and old files stay cached safely.
