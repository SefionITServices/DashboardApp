# Deploying to your VPS (one click)

The whole stack — web (nginx), API, Postgres — runs via Docker Compose.
Only the web port is exposed; the database and API stay internal.

## 1. Prepare the server (first time only)

```bash
# Install Docker + Compose plugin
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # then log out/in once
```

Open ports **80** (and 443 later) in your VPS firewall/security group.
Do **not** expose 3002 or 5432 — they are internal-only by design.

## 2. Get the code and configure secrets

```bash
git clone <your-repo-url> safon-dashboard && cd safon-dashboard
cp .env.example .env
nano .env    # set POSTGRES_PASSWORD and AUTH_SECRET (openssl rand -hex 32 for each)
```

## 3. Launch

```bash
chmod +x deploy.sh
./deploy.sh
```

Done — open `http://<your-server-ip>/` (or the `HTTP_PORT` you set).

## 4. First-run setup in the browser

1. **Login page → create the admin account** (shown automatically on a fresh server).
2. **Settings & API keys** → paste each network's keys, **Save**, then **Test** each one.
3. **Run sync now** (14-day lookback), then open **Monetization revenue**.
4. **Users** → add teammates (view-only) or other admins.

API keys entered in Settings persist in the `safon-data` Docker volume
(`/data/credentials.env`) across redeploys. Database users/data persist in
`safon-prod-pgdata`. Both volumes survive `docker compose down` (without `-v`).

## Update / redeploy

```bash
git pull
./deploy.sh        # rebuilds changed layers only
```

## Logs & troubleshooting

```bash
docker compose -f docker-compose.prod.yml logs -f api    # API logs (never prints secrets)
docker compose -f docker-compose.prod.yml ps             # container status/health
docker compose -f docker-compose.prod.yml down           # stop (data volumes are kept)
```

- **Login says database unavailable** → check `docker compose logs db`; AUTH_SECRET/POSTGRES_PASSWORD in root `.env` must match what the DB was first initialized with (changing POSTGRES_PASSWORD later does not change the existing volume's password).
- **Keys not saving** → ensure the `safon-data` volume exists; the API writes `/data/credentials.env` (mode 600).

## HTTPS (recommended next step)

Put a TLS terminator in front — simplest is **Caddy** on the host pointing at
`127.0.0.1:${HTTP_PORT}`, or Cloudflare Tunnel. When the public URL is HTTPS,
set `COOKIE_SECURE=true` in root `.env` and redeploy (`./deploy.sh`).
