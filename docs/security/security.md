# Security

## Authentication

- Email + password (bcrypt, cost 12). Login is rate-limited more aggressively than the global limit.
- Database-backed sessions: a random token is stored **hashed** in `Session`; the raw value lives only in the
  `tasnim_session` cookie (HttpOnly, SameSite=Lax, Secure in production).
- Sessions have an expiry, are revoked on logout/password change, and are rotated on login.
- A readable `tasnim_csrf` cookie + `X-CSRF-Token` header protect state-changing requests (double-submit).
- Accounts can be locked after repeated failures (`failedLoginCount`, `lockedUntil`).
- Seeded admin starts with `mustChangePassword=true`.

## Authorization

- Permissions are strings grouped by domain and seeded from `@tasnim/shared`; roles map to permissions in the database.
- `PermissionsGuard` runs server-side on every protected handler; the UI only hides what the API already forbids.
- `businessWide` is a role-derived capability for cross-store reporting/administration; it is never taken from the client.
- Store scope: `activeStoreId` is part of the session; `x-store-id` is only a stale-context check. Every list/detail query
  filters by the resolved store (or explicitly business-wide where the capability exists).
- Sensitive areas have narrower permissions: transfers with discrepancies, settlement corrections, audit access, settings.

## Data protection

- Validation whitelist + `forbidNonWhitelisted` rejects unexpected fields (mass-assignment defence).
- Audit sanitizer strips passwords, hashes, tokens, secrets, API keys, cookies and authorization headers recursively.
- Helmet is enabled (CSP disabled only because the Swagger UI is served from the same app; enable a suitable policy at the
  proxy if customised). `x-powered-by` is disabled.
- CORS uses an explicit origin allowlist with credentials enabled.
- Uploads: MIME allowlist (JPEG/PNG/WebP/PDF), size cap, random storage keys, directory traversal guard on delete, static
  serving with `crossOriginResourcePolicy: cross-origin`.
- Secrets come from environment variables only; `.env` is git-ignored. Provider API keys never leave the server.

## Money and stock integrity (security-adjacent)

- Store scope, prices, discounts, totals, stock and settlement matching are always recomputed server-side.
- Stock updates are conditional SQL statements; negative stock is rejected by the database update itself.
- Settlement raw payloads are immutable snapshots; corrections are audited with before/after values.
- Idempotency keys prevent duplicate order creation and duplicate courier bookings.

## Production checklist

- [ ] `COOKIE_SECURE=true`, HTTPS-only, HSTS at the proxy
- [ ] Strong `SESSION_COOKIE_NAME` secret strategy; rotate all seeded/default credentials
- [ ] `CORS_ORIGINS` limited to the real domain(s)
- [ ] Steadfast keys scoped to this integration; rotate if leaked
- [ ] Database user limited to the application schema; backups encrypted
- [ ] `UPLOAD_DIR` permissions restrict execution; no script execution from uploads
- [ ] Login throttling verified behind the proxy (`TRUST_PROXY=true` only when a trusted proxy exists)
- [ ] Audit log retention agreed with the owner; rows are append-only from the app
- [ ] Dependency audit (`pnpm audit`) run before go-live
- [ ] Error responses never include stack traces or SQL in production

## Known limitations

- Rate limiting is in-memory per process (no Redis on the target host).
- No 2FA yet; password policy is enforced on change.
- Local uploads require persistent disk; if the host cannot provide it, switch to an object-storage adapter before launch.
