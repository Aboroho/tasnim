# Implementation Status

_Last updated: 2026-12-06 (Phase 4 — frontend application implemented; build verified, runtime/browser QA still pending)_

## Honest verification summary

| Check | Status | Evidence |
| --- | --- | --- |
| `prisma/schema.prisma` parses and produces DDL | ✅ executed | `node scripts/offline-prisma.mjs validate` → `Schema valid: 64 models, 29 enums` |
| TypeScript API type-check | ✅ executed | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` → exit 0 |
| API unit tests | ✅ executed | `jest --runInBand` → 4 suites, 14 tests, all passing (pure money/pricing/normalisation/status mapping) |
| MySQL migration executed | ❌ **not executed** | No MySQL server or Docker in the environment; SQL was generated offline, never applied |
| Prisma client generated for runtime | ⚠️ partial | Only `.d.ts` types could be generated offline; there is no `index.js` runtime here |
| `nest build` / API boot | ❌ **not executed** | Runtime client and MySQL are unavailable |
| Seed executed | ❌ **not executed** | Depends on a live database |
| Steadfast live calls | ❌ **not executed** | No API credentials; payloads follow published provider docs and are normalised defensively |
| Frontend type-check | ✅ executed | `apps/web`: `tsc --noEmit` → exit 0 |
| Frontend production build | ✅ executed | `apps/web`: `next build` → 24 routes compiled and prerendered, exit 0 |
| Frontend browser QA / live API integration | ❌ **not executed** | No API boot (no Prisma runtime/MySQL); no browser session was run |
| CI runtime pipeline | ⏳ defined, not run | `.github/workflows/ci.yml` migrates/seeds/boots on MySQL 8 and runs `scripts/smoke.mjs`; never executed on GitHub from this sandbox |
| Settlement payload field names | ⚠️ unverified | Provider does not publish per-parcel payout field names; normalizer accepts several spellings and stores raw snapshots |

Nothing above that is marked "not executed" may be reported as working until Phase 4 verifies it.

## Phase 1 — Workspace & tooling ✅

- pnpm workspace (`apps/*`, `packages/*`), pinned toolchain (Node ≥20.11, pnpm 10.34.9, TS 5.9.3, Nest 11.2.12, Prisma
  6.19.3, Next 15.5.29, Tailwind 3.4.19).
- `@tasnim/shared`: enums, permission catalog + role templates, SKU builder/normaliser, BD phone helpers, money/Zod schemas.
- Offline Prisma tooling (`apps/api/scripts/offline-prisma.mjs`) for schema validation, client types and DDL without the
  Prisma engine binaries.

## Phase 2 — Database ✅ (defined, not migrated)

- `apps/api/prisma/schema.prisma`: 64 models / 29 enums covering identity, stores, catalog, inventory & cost ledger,
  transfers, purchasing (partial receiving, landed-cost allocations), customers, orders (item-level delivery outcomes),
  returns/inspections, exchanges, courier bookings/tracking, **settlements with dedicated columns on `Order` and immutable
  snapshots**, audit log, settings, attachments, sequences and idempotency.
- Initial migration SQL generated into `prisma/migrations/20261206000000_init/`.
- Invariants encoded: non-negative stock guarded in SQL updates, append-only movements, archive-only deletion, no silent
  SKU rewrites, one active settlement allocation per order (`lineId` unique, `isActive`, supersede timestamps).

## Phase 3 — API ✅ (code complete, unit-verified only)

Implemented modules:

- **Auth/identity**: login, logout, session rotation, CSRF, store switching, password change, users, roles, permissions,
  employees, stores.
- **Catalog**: categories, brands, attributes/values, products, variants, SKU generation/conflict preview, images,
  archive-only flows, stock-aware deletion guards.
- **Inventory**: balances, movement ledger, adjustments, damage, store transfers (draft → dispatch → partial receive),
  variant WAC ledger.
- **Purchasing**: suppliers, purchase orders (DRAFT → CONFIRMED → PARTIALLY_RECEIVED → FULLY_RECEIVED → COMPLETED),
  partial receipts with damaged/rejected quantities, landed-cost allocation methods (EXTENDED_VALUE / QUANTITY / EQUAL /
  DIRECT), cost approval lock, receipts listing.
- **Customers**: shared across stores, BD phone normalisation, store-scoped order history.
- **Orders**: idempotent creation, price/SKU snapshots, automatic customer creation by phone, reservations, edit with
  reservation recalculation, guarded status transitions, cancel/release, all-items-at-once dispatch, item-level delivery
  outcomes, notes, bulk creation with per-row results.
- **Returns**: request → expected → physical receipt → inspection/restock; courier returns never treated as received until
  physically scanned; customer returns increment item returned quantity; inspection controls sellable vs damaged.
- **Exchanges**: accepted return → separate replacement order → linked exchange with price difference; status sync from
  the replacement order; cancellation only before dispatch.
- **Couriers**: Steadfast adapter (create, status with return status, payments by page/payment id, ping), idempotent
  single booking with retry claim, sequential bulk booking, tracking events, status mapping; writes are never retried
  blindly.
- **Settlements**: fetch by Payment ID, immutable snapshots per fetch, idempotent unchanged re-fetch, defensive payload
  normalisation, invoice/consignment order matching, preview/confirm with allocation onto `Order` settlement columns,
  duplicate-settlement guards, audited corrections (supersede + reallocate), per-order settlement view.
- **Reporting/dashboard**: sales (with delivered-revenue and daily series), product performance, inventory valuation at WAC,
  purchases, returns, settlements, customers, stock movements; store-scoped dashboard with alerts and navigation badges.
- **Ops**: audit log query, system settings with public/login subset, sales channels, local file uploads, health endpoints.

API cross-cutting: global validation → typed 422 errors, global response envelope, exception filter, helmet, CORS
allowlist, throttling (including login), session guard, permission guard, request context/request IDs, Swagger with cookie
auth, static uploads.

## Known gaps / risks carried into Phase 4

1. **No live MySQL run** — migrations, FK behaviour, generated-column assumptions, decimal precision and query plans are
   unverified. Raw SQL reports target MySQL 8 syntax.
2. **Prisma runtime missing in this sandbox** — `nest build`/boot cannot succeed here; generate the client with network
   access on the target machine.
3. **Steadfast payout line field names unconfirmed** — normalizer accepts common variants, raw payload is preserved, and
   corrections exist. Verify against a real Payment ID before go-live.
4. `@prisma/client/library` import emitted by the offline generator is patched to
   `@prisma/client/runtime/library`, and `tsconfig` maps `.prisma/client/*`; standard `prisma generate` is expected to make
   both workarounds unnecessary.
5. Uploads use local disk (`UPLOAD_DIR`); Hostinger persistent-storage behaviour must be verified before production use.
6. Rate limiting is in-memory (no Redis); acceptable for a single Node process.

## Phase 4 — Frontend ✅ (implemented and built; runtime integration unverified)

`apps/web` implements the full navigation from `docs/frontend/ui.md`:

- **Auth**: login (Suspense-wrapped `useSearchParams`, `next` redirect), auth context with permission checks and store
  switching, must-change-password banner.
- **Dashboard**: `/dashboard/summary` KPIs, alerts, pipeline, low stock, recent orders; 120 s refetch.
- **Products**: list (card grid, filters, stock badges), detail (variant balances, attributes, images, archive), create
  (attribute value matrix generating variant SKUs via `@tasnim/shared` `buildVariantSku`, image upload).
- **Inventory**: balances with low-stock filter, movements, adjustments (reason/direction/quantity), store transfers
  (create via product picker, dispatch, partial receipt with discrepancy quantities).
- **Purchases**: list, create draft (supplier, date, lines with unit cost), detail with confirm/receive (partial
  quantities)/complete/cancel, additional costs and receipts display.
- **Orders**: list (search/status/CSV), create (product picker, idempotency key, server-side totals), detail
  (confirm/hold, dispatch, item delivery outcomes, cancel, notes, courier booking/sync, settlement card, timeline), edit
  (locked after dispatch; header, lines, charges).
- **Returns**: list, create from an eligible order with per-item returnable quantities, expect, receive, inspect
  (accepted/damaged/rejected), cancel, exchange hand-off.
- **Exchanges**: list, create from inspected returns with replacement lines, sync status, cancel.
- **Couriers**: provider configuration badge, ping, bookings list with tracking sync and event history.
- **Settlements**: list, fetch by Payment ID, detail with lines/match status, ignore line with reason, confirm with
  optional unmatched lines, corrections display.
- **Customers**: search, create/edit, detail with order and return history.
- **Reports**: sales (totals, status/payment/channel breakdowns, daily series), product performance, inventory valuation,
  date-range presets and custom range.
- **Settings**: JSON system settings editor (bulk save), stores list/create/edit/status, users list/create/edit
  (name, phone, role, stores)/status/reset with one-time temporary password display.
- **Catalog setup**: categories (create/edit/parent/delete-unused), brands, attributes with ordered reusable values.
- **Suppliers**: list, create/edit, deactivate and per-supplier purchase history.
- **Roles**: role cards with permission counts, create/edit and grouped permission matrix; ADMIN permissions locked.
- **Audit**: filterable append-only trail with before/after JSON snapshots, actor, request ID and IP.
- **Orders**: row selection with bulk Steadfast booking and per-order results, alongside create/list/detail/edit.
- **Purchase costs**: add landed cost (allocation basis) and approve/unapprove before receiving.
- **Settlements**: line corrections with reason, alongside fetch/confirm/ignore.
- **Variants**: inline edit of price, purchase cost, barcode and status from the product page.

Verification actually executed:

```bash
cd apps/web
./node_modules/.bin/tsc --noEmit     # exit 0
./node_modules/.bin/next build       # exit 0 — 24 routes

cd ../../apps/api
node --check scripts/smoke.mjs       # smoke script syntax verified
prisma generate                      # attempted → blocked: binaries.prisma.sh unreachable
```

Still not executed: API boot, migrations/seed, HTTP calls from the browser, phone-viewport QA, non-admin role walkthrough,
and one real Steadfast booking/settlement. `apps/web` calls are typed against the API DTO/service shapes read from this
repository, not against a running server.

## Runtime verification path (ready, blocked only by environment)

- `apps/api/scripts/smoke.mjs` logs in with the seeded admin and exercises health, auth, every read endpoint, order meta,
  variant search, courier ping and bad-password rejection; exits non-zero on any failure.
- `.github/workflows/ci.yml` provides a MySQL 8.4 service, runs `prisma migrate deploy`, seeds, builds and boots the API,
  then runs the smoke script; it also type-checks/tests the API and builds the web app on every push/PR.
- Local attempt in this sandbox: `prisma generate` fails at the engine download
  (`binaries.prisma.sh` unreachable) and no MySQL server exists, so neither the API nor the smoke test can run here.
  Do not treat the runtime checklist as passed until CI or a real machine reports green.
