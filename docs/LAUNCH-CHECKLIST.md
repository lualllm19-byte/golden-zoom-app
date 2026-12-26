# Launch checklist

**Content and legal**
- [ ] `site/config.json` completed; legal pages reviewed by a lawyer; Arabic wording checked by a native speaker
- [ ] Real social links added; real contact details on the Start page and in the footer
- [ ] Prices confirmed in Settings; package contents on the Packages page match what you actually deliver
- [ ] Diversity Visa fee and rules re-checked against the official government source

**Security**
- [ ] `APP_SECRET`, email key stored in a secret manager; `.env` not in git
- [ ] Admin created, two-factor on, recovery codes stored offline; at most 2-3 Sub-admins
- [ ] `/healthz` says `"database":"postgres"`
- [ ] CDN WAF, bot protection and rate-limit rules on
- [ ] Independent penetration test done and findings fixed
- [ ] Backups running and a restore tested

**Quality**
- [ ] `npm test` passes; `npm run build` passes with `NODE_ENV=production`
- [ ] Email confirmation and password reset work end to end with your provider
- [ ] Pages tested on a phone on a slow connection, in English and Arabic
- [ ] Search Console and Bing Webmaster verified; sitemap submitted; Business Profile created
- [ ] Uptime monitor and alert contacts set
