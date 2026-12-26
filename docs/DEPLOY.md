# Putting Golden Zoom online (Render + a PostgreSQL database)

## 1. Create the database

Use any PostgreSQL host. Free plans that keep data (check their current limits): Neon, Supabase.
Do not use Render's free database for real clients: Render deletes free databases after a limited time.

Copy the connection address. It starts with `postgres://` or `postgresql://` and contains a password, so never put it in the code or send it to anyone.

## 2. Settings in Render (service > Environment)

| Name | Value |
|---|---|
| `DATABASE_URL` | the address from step 1 |
| `ADMIN_SETUP_CODE` | 16 or more random characters you make up |
| `APP_SECRET` | 32 or more random characters (keep it if it is already set) |
| `BASE_URL` | `https://golden-zoom-app.onrender.com`, or your own domain |

Save. Render restarts the site and the app creates its tables by itself.
Open `/healthz`: it must say `"database":"postgres"`.

## 3. Create the Admin

1. Open `/en/app/setup/`.
2. Type the setup code, your name, your email and a password you choose.
3. Scan the QR code with an authenticator app and save the recovery codes.
4. Delete `ADMIN_SETUP_CODE` in Render. The code also stops working by itself after one use.

**Forgot the Admin password or lost the phone?** Put a new `ADMIN_SETUP_CODE` in Render and repeat these steps with the same email.

## 4. Email (optional)

Without email, new accounts work without confirmation and the Admin copies password links from People.
To send them automatically, create a free Brevo account with the contact email, make an API key there and add it in Render as `BREVO_API_KEY`.
Set `MAIL_FROM` once you own a domain and have confirmed it in Brevo; until then messages may land in Spam.
Another provider with a JSON API works through `MAIL_API_URL`, `MAIL_API_KEY` and `MAIL_FROM`.

## 5. Look after it

* Turn on backups at the database host, and test restoring one.
* Watch `/healthz` with an uptime monitor.
* Free servers sleep when nobody visits, so the first visit is slow. A paid plan removes that.

## Your own server instead

Fill in `.env` (see `.env.example`), then `docker compose up -d --build`.
