# Deployment

Nothing in this repository deploys automatically. These steps are for when you decide to run LevelUp OS beyond `npm run dev`.

## Option A — Docker Compose (recommended)

1. On the host, copy `.env.example` to `.env` and set at least `POSTGRES_PASSWORD`, `SESSION_SECRET` (≥ 32 random chars) and `APP_ORIGIN_PROD` (the exact URL users type, e.g. `https://levelup.example.com`).
2. Build and start the database and the app container (API + built UI on one origin; migrations run at start-up):
   ```bash
   docker compose --profile app up -d --build
   ```
   The app listens on `127.0.0.1:${APP_PORT:-8080}`; the database on `127.0.0.1:${POSTGRES_PORT:-5434}`. Neither is exposed to the network.
3. Create the owner (once) — the script prompts for a password:
   ```bash
   docker compose exec -it app node apps/api/dist/scripts/create-owner.js --email you@example.com --name Aman
   ```
4. Put a TLS reverse proxy in front (Caddy, Nginx, Traefik, Cloudflare Tunnel). Then set in `.env`:
   `COOKIE_SECURE=true`, `TRUST_PROXY=true`, `APP_ORIGIN_PROD=https://…` and restart: `docker compose --profile app up -d`.
   Example Caddyfile:
   ```
   levelup.example.com {
     reverse_proxy 127.0.0.1:8080
   }
   ```

Upgrades: `git pull && docker compose --profile app up -d --build` (migrations apply automatically; data stays in the `levelup_pgdata` volume).

## Option B — Node directly

```bash
npm ci
npm run build
npm run db:migrate
SERVE_WEB=true NODE_ENV=production npm start      # serves UI + API on PORT
```
Run it under a process manager (pm2, systemd, NSSM on Windows) behind HTTPS.

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `APP_ORIGIN` | yes | Exact browser origin; mutations from other origins are rejected |
| `SESSION_SECRET` | yes | ≥ 32 chars; HMAC key for stored session token hashes |
| `PORT` | no | API port (default 4100) |
| `SESSION_DAYS` | no | Session lifetime (default 14) |
| `COOKIE_SECURE` | prod | `true` behind HTTPS |
| `TRUST_PROXY` | prod | `true` behind a reverse proxy (correct client IPs for rate limiting) |
| `SERVE_WEB` | no | `true` to serve `apps/web/dist` from the API |
| `TEST_DATABASE_URL` | tests | Must differ from `DATABASE_URL`; tests refuse otherwise |
| `AI_PROVIDER` | no | `none` (default), `openai` (any OpenAI-compatible endpoint) or `anthropic` |
| `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` | if AI | Key stays server-side only |
| `AI_DAILY_REQUEST_LIMIT`, `AI_MAX_OUTPUT_TOKENS`, `AI_TIMEOUT_MS` | no | Cost and latency controls |
| `LOGIN_RATE_LIMIT` | no | Failed logins per 15 min per IP (default 10) |

Invalid or missing variables stop the server at start-up with a list of the offending names (values are never printed).

## Backups

* **App-level JSON** (portable, owner data only, no secrets): Settings → Data & backup → *Download full backup*. Restore there with a preview and a typed `REPLACE` confirmation; restore is a single transaction.
* **Database snapshot**: `npm run backup` → `backups/levelup-YYYYMMDD-HHMMSS.dump` (pg_dump custom format via the `db` container).
  Restore: stop the app, take a fresh backup, then `npm run restore -- backups/<file>.dump --yes` (single transaction, rolls back on error).
* Schedule `npm run backup` daily (Windows Task Scheduler / cron) and copy `backups/` to private, encrypted storage. Test a restore periodically.

## Security checklist before exposing to the internet
- HTTPS only, `COOKIE_SECURE=true`, `TRUST_PROXY=true`, correct `APP_ORIGIN_PROD`.
- Strong owner password (≥ 12 chars); change with Settings → Security or `--reset-password`.
- Keep the database bound to localhost; never publish port 5432/5434.
- Keep `.env` and `backups/` private; rotate `SESSION_SECRET` to sign everyone out.
- `npm audit --omit=dev` periodically; known accepted items are listed in `docs/PROGRESS.md`.
