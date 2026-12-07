# Deployment — Hostinger Business Web Hosting

Target constraints assumed (must be verified with the host before go-live):

- Node.js application support (a single long-running Node process), no Docker
- MySQL 8 database with remote/local access from the app
- Environment variables configurable in the panel
- Persistent writable storage for uploads
- No Redis, no always-on workers beyond the app process, cron available via hPanel

> Nothing in this document has been executed against Hostinger. Treat every step as a checklist to verify.

## Topology

```
public_html (or app root)
  ├── apps/web  (Next.js production server, reverse-proxied at https://<domain>/)
  └── apps/api  (NestJS, reverse-proxied at https://<domain>/api/*)
```

Recommended: run **two Node applications** and configure the web app's rewrite/proxy so the browser only sees one origin:

- `/api/v1/*`, `/api/docs`, `/uploads/*`, `/health` → API process
- everything else → Next.js process

Same-origin keeps the session cookie simple (no cross-site cookie issues) and avoids CORS in production.

## Build & release

```bash
pnpm install --frozen-lockfile
pnpm --filter @tasnim/shared build
pnpm --filter @tasnim/api prisma:generate
pnpm --filter @tasnim/api build
pnpm --filter @tasnim/web build

cd apps/api
pnpm prisma:deploy        # applies committed migrations
pnpm prisma:seed          # first deploy only (idempotent)
```

Start commands:

- API: `node apps/api/dist/main.js` (binds `0.0.0.0:$PORT`)
- Web: `pnpm --filter @tasnim/web start` (Next start on `$PORT`)

## Environment variables

Set at minimum:

```
NODE_ENV=production
PORT=<assigned>
DATABASE_URL=mysql://user:pass@host:3306/db
API_PUBLIC_URL=https://<domain>
CORS_ORIGINS=https://<domain>
SESSION_COOKIE_NAME=tasnim_session
SESSION_TTL_DAYS=7
COOKIE_SECURE=true
TRUST_PROXY=true
UPLOAD_DIR=/home/<user>/uploads
MAX_UPLOAD_MB=5
STEADFAST_BASE_URL=https://portal.packzy.com/api/v1
STEADFAST_API_KEY=...
STEADFAST_SECRET_KEY=...
SEED_ADMIN_EMAIL=...
SEED_ADMIN_PASSWORD=...      # only used on first seed, then remove
```

## Uploads

- Point `UPLOAD_DIR` at a directory **outside** the build output and back it up with the database.
- The API serves `/uploads/*` with long cache headers. Ensure the reverse proxy does not block that path.
- If persistent disk is unavailable, replace `UploadsService` with an object-storage adapter before launch.

## Scheduled work

The API is stateless apart from the database and uploads. Optional cron jobs (hPanel or external scheduler) can call:

- `POST /api/v1/couriers/bookings/:id/sync` for active bookings (or a custom token-protected job endpoint using
  `TRACKING_SYNC_TOKEN` if added later)
- nightly MySQL backup (`mysqldump`) to off-host storage

There are no in-process workers that need a separate dyno.

## Operations

- Health: `GET /health` and `/health/live`.
- Logs: API logs to stdout/stderr; capture via the panel. Set `NODE_ENV=production` to reduce verbosity.
- Backups: database daily + uploads daily; test restore quarterly.
- Rollback: keep the previous release directory and the previous migration state; migrations are additive in this phase, but
  never roll back by deleting columns without a backup.
- Scaling: a single process is expected. If horizontal scaling is added, in-memory throttling becomes per-instance and
  session cookies must remain sticky or move to a shared store.

## Pre-flight verification (do not skip)

- [ ] Node version supported by the host (≥ 20.11) and process restarts on crash
- [ ] MySQL 8 connection + `prisma migrate deploy` succeeds
- [ ] Persistent uploads survive a redeploy
- [ ] HTTPS + secure cookie + CSRF round-trip works through the proxy
- [ ] Timezone `Asia/Dhaka` on the server and in MySQL, and date reports match business expectation
- [ ] One real Steadfast booking + Payment ID fetch works from the host (outbound HTTPS allowed)
- [ ] Backup/restore rehearsed
