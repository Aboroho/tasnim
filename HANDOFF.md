# Handoff

## Current task — policy reconciliation and implementation continuation (2026-12-07)

The documentation reconciliation phase is complete; see `docs/business/business-rules.md`, `docs/decisions/OPEN-DECISIONS.md`, `docs/decisions/BUSINESS-POLICY-REVIEW.md`, `docs/accounting/accounting-requirements.md`, `docs/implementation-plan-operational.md` and `prompts/README.md`.

Implementation now covers separate nullable `Order.orderDiscount` for new orders (legacy rows remain NULL; repricing requires a source-verified amount); WAC reduction at confirmed delivery and customer-return WAC addition at physical receipt; multiple Payment IDs per order with append-only allocations and derived summaries; and the accounting API/schema (accounts, July–June fiscal periods, balanced manual journal draft/post, close guard, pending-event capture, accountant-gated effective-dated posting-rule drafts/activation and processing, and linked reversal drafts). Pending accounting events are wired to order deliveries, purchase receipts, physical return receipts and settlement confirmation/correction. Three additive migrations are present but NOT applied to MySQL. Offline schema validation, API typecheck, unit tests and API build pass; no DB/runtime/concurrency verification.

Still unimplemented: accounting configuration forms and ledger reports (the new review workspace is partial); catalog metadata/variant gaps; high-risk maker-checker; supplier invoice/AP/payment allocation workflows; granular customer address/duplicate-phone UX; bulk order entry; provider line identity verification; full dashboard integration. OPEN-010..014, unknown remainder of OPEN-006, tax/charge/account mappings and Steadfast contract stay open. Historical WAC rows need an auditable reconciliation before rollout; delivery return-cost linkage is not exact because the current cost snapshot is captured at order creation.

The original BRD and referenced master project prompt are absent from tracked files; neither was recreated or changed, and no original checksum is asserted.

### Next sequence

1. `prompts/00-accounting-foundation.md`: schema, gated rules/event processor, reversal draft/post, helper/service tests and SQL are implemented. Remaining in this prompt: UI/report surfaces and MySQL/runtime/concurrency acceptance. Keep every mapping gated. Then execute prompts 01–06 for catalog, inventory approvals/custody, purchasing/AP, customer/orders, settlements and dashboard/report integration.
2. Add DB-backed migration/concurrency tests, then browser/role verification. Provider identity/live Steadfast and Hostinger checks remain externally gated.
3. Reconcile historical aggregate discounts, WAC ledger and legacy settlement caches from source evidence; do not infer or rewrite legacy rows.

## Where the project stands

- **Redesign refinement (2026-12-07):** navigation is grouped by work area; product and inventory pages now use expandable
  base-product/variant hierarchy; inventory has a server-side parent aggregate endpoint; Payments has provider-list sync
  with idempotent detail fetch and per-record result counts. See `docs/implementation-plan-redesign.md` and the Unreleased
  changelog. No schema migration was needed.
- The just-added inventory projection and payment sync were typechecked and unit-tested but have **not** been exercised
  against MySQL or a live Steadfast account. Do not infer runtime verification from earlier CI for these new endpoints.
- **Phase 1 (workspace)** and **Phase 2 (database definition)** are complete.
- **Phase 3 (API)** is code-complete: every domain module, guards, validation, Swagger, seed and unit tests exist.
- **Phase 4 (frontend)** is implemented (24 routes) and builds.
- **Runtime integration is verified in CI** (PR #1, run 47771489867): MySQL 8.4 migration, seed, API build/boot, the
  read-only smoke suite and the write-path E2E (purchase → receive → order → return → exchange → transfer) all pass.
  Browser QA, phone viewport, non-admin roles and live Steadfast calls remain unverified.

## What was actually executed (do not overstate)

```bash
corepack pnpm install --frozen-lockfile              # exit 0
corepack pnpm --filter @tasnim/shared build           # exit 0
cd apps/api
node scripts/offline-prisma.mjs validate             # latest: 71 models, 35 enums
node scripts/offline-prisma.mjs types                # offline Prisma declarations
./node_modules/.bin/tsc -p tsconfig.json --noEmit     # exit 0 after offline types
./node_modules/.bin/jest --runInBand                  # latest: 10 suites / 39 tests

cd ../../apps/web
./node_modules/.bin/tsc --noEmit                      # exit 0
./node_modules/.bin/next build                        # exit 0 — 24 routes
./node_modules/.bin/eslint . --max-warnings=0          # blocked: no ESLint 9 flat config
```

Executed in CI (not in this sandbox): `prisma generate`, `prisma migrate deploy`, `prisma:seed`, `nest build`, API boot,
`scripts/smoke.mjs` and `scripts/e2e.mjs` — all green in run 47771489867. The E2E covers partial receiving, landed cost,
weighted average cost, reservation/dispatch/delivery stock math, returns, exchanges and transfers. Database runtime is
blocked here by Prisma engine access and the lack of MySQL. ESLint is also blocked by the missing flat config. Still
unverified for this redesign: MySQL execution of the new read/sync endpoints, browser/API integration, phone viewport,
non-admin roles and live Steadfast booking/settlement.

## Exact next task

**Finish the remaining staff-facing gaps and validate the redesign on an isolated MySQL-backed API (not done in this sandbox).**

1. Add a permission-aware bulk-order-entry screen using the existing `POST /orders/bulk` contract; keep each row independently validated and show retryable per-row results. Do not expose it as a dead link before implementation.
2. Locally (network + MySQL 8): `pnpm install && pnpm --filter @tasnim/shared build`, `prisma generate`,
   `prisma migrate deploy`, `prisma:seed`, `pnpm dev:api`, then `pnpm smoke` and `pnpm test:e2e` in another shell (the
   same scripts CI runs; the E2E creates uniquely named records, so use a non-production database).
3. Exercise `GET /api/v1/inventory/products` with seeded balances and verify each parent equals the sum of its active-store
   variant children, including reserved, in-transit, courier, damaged and awaiting-inspection figures. Verify page boundaries
   and authorized store switching.
4. Exercise `POST /api/v1/settlements/sync?page=1` with a test provider response and verify created/unchanged/updated/failed
   counts, unchanged-snapshot idempotency, malformed-list no-write behavior, and no auto-confirmation. Do not use live
   financial data for a first test.
5. With the API up, run `pnpm dev:web` and walk the full flow at a phone width and as a non-admin role:
   catalog setup → product → purchase (costs + receive) → order → confirm → dispatch → courier booking → delivery
   outcome → return → inspect → exchange → settlement fetch/confirm/correct.
6. Record the real Steadfast booking and Payment ID payloads; adjust the settlement normalizer only if field names
   differ, keeping raw snapshots intact.
7. Update `IMPLEMENTATION_STATUS.md`, `CHANGELOG.md` and this file with observed results.

## Before Phase 4 can be called done

- ~~Run migrations + seed against MySQL 8~~ — done in CI run 47771489867.
- ~~Boot the API and exercise the endpoint surface over HTTP~~ — done by `scripts/smoke.mjs` in the same run.
- ~~Verify the write path (purchase/receipt, order/delivery, return, exchange, transfer)~~ — done by `scripts/e2e.mjs`.
- Test the web app in a browser on a phone viewport and verify permission-aware navigation as a non-admin role.
- Verify one real Steadfast booking and one real Payment ID settlement; record the raw payload shape and adjust the
  normalizer if the field names differ.

## Environment gotchas

- Prisma CLI (`validate/generate/migrate diff`) needs `binaries.prisma.sh`; this sandbox cannot reach it. Use
  `apps/api/scripts/offline-prisma.mjs` to revalidate schema/types/DDL if you change the schema.
- The offline generator writes an `index.d.ts` whose runtime import is patched to
  `@prisma/client/runtime/library`. `tsconfig.json` maps `.prisma/client/*` to `node_modules/.prisma/client/*`. On a machine
  with network access, `prisma generate` replaces both and the workarounds become harmless.
- There is no `@prisma/client` runtime `index.js` here, so any test that instantiates Prisma will fail in this sandbox;
  current tests deliberately cover pure logic only.
- `pnpm --filter @tasnim/api typecheck` runs `prisma generate` first (correct for CI with network). Offline, invoke `tsc`
  directly as shown above.
- No MySQL/Docker/mysqld is installed. Do not claim migrations ran.

## Key files

| Area | Path |
| --- | --- |
| Schema (64 models) | `apps/api/prisma/schema.prisma` |
| Initial migration SQL | `apps/api/prisma/migrations/20261206000000_init/migration.sql` |
| Seed | `apps/api/prisma/seed.ts` |
| App wiring | `apps/api/src/app.module.ts`, `src/main.ts` |
| Money helpers | `apps/api/src/common/money/*` |
| Inventory ledger | `apps/api/src/modules/inventory/inventory-ledger.service.ts` |
| WAC | `apps/api/src/modules/inventory/variant-cost.service.ts` |
| Orders | `apps/api/src/modules/orders/orders.service.ts` |
| Settlements | `apps/api/src/modules/settlements/settlements.service.ts` |
| Courier adapter | `apps/api/src/modules/couriers/steadfast.provider.ts` |
| Permissions catalog | `packages/shared/src/permissions.ts` |

## Default credentials / config

- Admin email: `SEED_ADMIN_EMAIL` (default `admin@tasnim.local`)
- Admin password: `SEED_ADMIN_PASSWORD` (default `ChangeMe123!`, must change on first login)
- Two stores seeded: `DHAKA-01`, `ONLINE-01`
- Channels: FACEBOOK, WEBSITE, OFFLINE, WHATSAPP, PHONE
