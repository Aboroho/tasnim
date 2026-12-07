# Implementation Status

## Documentation/policy reconciliation — 2026-12-07

Completed a documentation-only reconciliation on current branch. Authoritative owner-approved policy is in `docs/business/business-rules.md`; open items and preserved unresolved OPEN-006 scope are in `docs/decisions/OPEN-DECISIONS.md`; code/schema gaps and migration hazards are in `docs/decisions/BUSINESS-POLICY-REVIEW.md`; double-entry requirements are in `docs/accounting/accounting-requirements.md`; execution order is `docs/implementation-plan-operational.md` and `prompts/README.md`.

Important approved changes: double-entry accrual accounting required at initial release (July–June; accountant mappings gated); order-level discounts remain separate and are never allocated to lines; WAC includes all owned custody and is not reduced at dispatch; delivery is completed-sale/COGS point; return enters owned quarantine on physical receipt at original cost; multiple settlement Payment IDs/allocations per order. OPEN-010..014, unknown portions of OPEN-006, accountant mappings, tax/charges, privacy/hosting specifics, high-risk thresholds and Steadfast contract remain open.

The initial policy-reconciliation pass was documentation-only; a follow-on implementation pass then updated order discount persistence, WAC event timing, and settlement allocation multiplicity. The application/schema changes have not been applied to MySQL, and historical CI evidence below predates these policy changes. Original BRD and referenced master prompt were absent from tracked files; neither was reconstructed/modified, and no BRD checksum is claimed.

_Last updated: 2026-12-07 (policy reconciliation plus partial accounting/order/WAC/settlement implementation; current additive migrations await MySQL)_

### Follow-on implementation changes and verification (2026-12-07)

- `Order.orderDiscount` is nullable for legacy safety; create persists it for new orders. Legacy pricing edits require a reviewed explicit order discount. No old aggregate values were decomposed.
- Dispatch no longer reduces WAC. Confirmed delivery reduces owned WAC and appends a `SALE_DELIVERED` cost-ledger entry. Customer physical return receipt restores WAC from the stored order-item snapshot; inspection no longer controls that addition. The order-item cost snapshot is captured at order creation, not per delivery tranche, and the return service still falls back to current average when absent; exact dispatch-cost linkage remains incomplete.
- Settlement allocation model permits multiple historical allocations per provider line; service permits multiple active lines/payment IDs per order, appends correction allocations, serializes order summary updates and derives legacy summary columns from active allocations. More than one active payment produces null singular IDs. Provider line identity remains unverified.
- Added core accounting schema/API: accounts, July–June fiscal year periods, balanced draft/post journals, close guards, idempotent pending events and Admin/Accountant permission guard. Delivery, purchase-receipt, physical-return receipt and settlement confirmation/correction now create pending events. Accountant-gated effective-dated posting-rule drafts/activation and event processing now exist, as does reversal-draft creation with original journal status updated only when reversal is posted. Added a permission-aware accounting review workspace for periods, accounts, posting rules, pending-event processing and journal post/reversal-draft actions. Manual journal/account/rule configuration forms and ledger reports remain incomplete; reversal drafts can be posted to mark the original journal reversed. No chart or mappings are seeded.
- Added additive SQL: `20261207000000_separate_order_discount`, `20261207000100_multi_settlement_allocations`, and `20261207000200_accounting_foundation` (including PostingRule tables). SQL is authored but NOT applied to MySQL. No migration deploy, API runtime, concurrency, browser or provider call was run.
- Added decimal settlement-summary and journal-balance tests.

Commands run after implementation:

```text
apps/api: node scripts/offline-prisma.mjs validate → latest schema: 71 models, 35 enums
apps/api: node scripts/offline-prisma.mjs types → offline declarations written
apps/api: tsc -p tsconfig.json --noEmit → exit 0
apps/api: nest build → exit 0 (after accounting posting-rule/reversal changes)
apps/api: jest --runInBand → latest 10 suites, 39 tests passed (decimal journal, mapping/date guards, permission, event upsert, reversal posting)
packages/shared: corepack pnpm --filter @tasnim/shared build → exit 0
apps/web: tsc --noEmit → exit 0
apps/web: next build → exit 0, 24 routes including `/accounting`
```

These checks do not prove that the additive migrations apply or that new transaction workflows work against MySQL.

## Honest verification summary

| Check | Status | Evidence |
| --- | --- | --- |
| Current `prisma/schema.prisma` parses and produces DDL | ✅ executed | `node scripts/offline-prisma.mjs validate` → latest `Schema valid: 71 models, 35 enums`; offline only |
| TypeScript API type-check | ✅ executed | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` → exit 0 |
| API unit tests | ✅ executed | `jest --runInBand` → 10 suites, 39 tests passed; includes journal precision/balance, accounting mapping/date, role denial, event upsert and reversal-post behavior |
| Historical baseline migration executed | ✅ executed (CI, pre-policy changes) | PR #1 CI run [47771489867](https://github.com/Aboroho/tasnim/actions/runs/47771489867): initial migration `prisma migrate deploy` on MySQL 8.4, exit 0; does not include current additive migrations |
| Current three additive migrations | ❌ not executed | SQL committed in worktree only; no MySQL service available in this run |
| Prisma client generated for runtime | ✅ executed (CI) | `prisma generate` in CI produced the runtime client used by `nest build` and boot |
| Current `nest build` | ✅ executed locally | `./node_modules/.bin/nest build` → exit 0; API not booted |
| Historical API boot | ✅ executed (CI, pre-policy changes) | `node apps/api/dist/main.js` booted/mapped routes in run 47771489867; does not exercise current new module/DB migration |
| Seed executed | ✅ executed (CI) | `prisma:seed` exit 0 against MySQL 8.4 (admin, stores, catalog and demo rows) |
| Steadfast live calls | ❌ **not executed** | No API credentials; payloads follow published provider docs and are normalised defensively |
| Frontend type-check | ✅ executed | `apps/web`: `tsc --noEmit` → exit 0 |
| Frontend production build | ✅ executed | Current `apps/web`: `next build` → 24 routes compiled and prerendered, exit 0 |
| ESLint | ⚠️ blocked | `eslint` v9 exits because the repository has no `eslint.config.*` flat configuration; lint was not reported as passing |
| Frontend browser QA / live API integration | ❌ **not executed** | API now boots in CI, but no browser session has been run against it |
| Historical CI runtime pipeline | ✅ green (pre-policy changes) | Run 47771489867 verified the then-current build/migration/smoke/E2E; it does not cover current new accounting APIs or additive migrations |
| Historical write-path E2E | ✅ executed (CI, pre-policy changes) | Existing script verified baseline purchasing/order/return/exchange/transfer flow; current WAC/accounting/settlement migrations were not included |
| Settlement payload field names | ⚠️ unverified | Provider does not publish per-parcel payout field names; normalizer accepts several spellings and stores raw snapshots |

Anything marked "not executed" remains unverified; do not report it as working.

## 2026-12-07 redesign refinement

- Read the continuity docs, Prisma schema, API routes/services, frontend routes/components, existing permission model and Steadfast contract before changing implementation. Full analysis and staged plan: `docs/implementation-plan-redesign.md`.
- Replaced flat navigation with grouped, permission-aware work areas. Returns, exchanges and courier no longer occupy top-level nav; existing detail/workflow routes and functionality were retained.
- Products now show base products in a parent table/card and load variants into an inline expandable child panel. Category/brand/status/search remain available; child rows show SKU, attributes, effective price, inheritance/override hint, availability and status.
- Added store-scoped `GET /inventory/products`: aggregates the existing per-store variant balances before paginating by base product, and returns child variant balances. Inactive variants are included so any remaining operational stock is not hidden. No stock-write path was changed; adjustment actions still target the individual variant ledger.
- Inventory UI now renders aggregated parent totals and expandable variant details, adapting to cards on narrow screens. Movement history, transfers and variant adjustment remain in the inventory area.
- Payments workspace now distinguishes provider-page synchronization from manual Payment ID detail fetch. `POST /settlements/sync?page=N` fetches recognized payment IDs from the documented list response, retrieves each detail snapshot through the existing provider API service, reports per-row result counts, and does not confirm allocations automatically.
- Added focused table alignment, reveal motion, loading feedback, accessible disclosures and reduced-motion handling. No Prisma schema/data migration was made.
- Newly added API behavior is typechecked but not exercised against MySQL or live Steadfast. Existing CI evidence predates these endpoint changes.
- A dedicated bulk-order-entry screen remains unfinished: the backend bulk endpoint exists, but no staff-facing bulk order form was added in this refinement. The dead-end nav link was intentionally not exposed.

Commands actually executed for this refinement:

```bash
corepack pnpm install --frozen-lockfile                       # exit 0
corepack pnpm --filter @tasnim/shared build                    # exit 0
cd apps/api && node scripts/offline-prisma.mjs validate        # latest 71 models, 35 enums; exit 0
cd apps/api && node scripts/offline-prisma.mjs types           # exit 0
cd apps/api && ./node_modules/.bin/tsc -p tsconfig.json --noEmit # exit 0
cd apps/api && ./node_modules/.bin/jest --runInBand            # 26/26 passing
cd apps/web && ./node_modules/.bin/tsc --noEmit                # exit 0
cd apps/web && ./node_modules/.bin/next build                  # exit 0 — 24 routes
eslint (web and API)                                           # blocked — no ESLint 9 flat config
```

## Phase 1 — Workspace & tooling ✅

- pnpm workspace (`apps/*`, `packages/*`), pinned toolchain (Node ≥20.11, pnpm 10.34.9, TS 5.9.3, Nest 11.2.12, Prisma
  6.19.3, Next 15.5.29, Tailwind 3.4.19).
- `@tasnim/shared`: enums, permission catalog + role templates, SKU builder/normaliser, BD phone helpers, money/Zod schemas.
- Offline Prisma tooling (`apps/api/scripts/offline-prisma.mjs`) for schema validation, client types and DDL without the
  Prisma engine binaries.

## Phase 2 — Database baseline ✅ (initial migration only; current additive migrations pending)

- Baseline `apps/api/prisma/schema.prisma` had 64 models / 29 enums; the current branch has 71 models / 35 enums including approved policy and accounting changes. Baseline domains included identity/stores, catalog, inventory/cost ledger, transfers, purchasing, customers/orders, returns/inspections, exchanges, couriers/settlements, audit, settings, attachments, sequences and idempotency.
- Initial migration SQL generated into `prisma/migrations/20261206000000_init/`.
- Baseline invariants included non-negative stock guards, append-only movements, archive-only deletion and stable SKUs. Current policy supersedes the old one-active-allocation-per-order rule; this branch removes the `lineId` unique index to retain immutable correction allocations and supports multiple payments per order (migration not applied).

## Phase 3 — API ✅ (unit- and HTTP-verified in CI)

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

## Known gaps / risks

1. **No browser run yet** — CI proves the HTTP surface and write path, but nobody has clicked through the UI; phone
   viewport, non-admin roles and form validation remain unverified until the walkthrough in `HANDOFF.md`.
2. **Steadfast payout line field names unconfirmed** — the normalizer accepts common variants, raw payloads are preserved
   and corrections exist, but no real Payment ID has been fetched. Verify before go-live.
3. **Courier and settlement write paths are not exercised in CI** — CI runs without provider credentials; only the
   unconfigured (`409 COURIER_NOT_CONFIGURED`) path is covered.
4. Uploads use local disk (`UPLOAD_DIR`); Hostinger persistent-storage behaviour must be verified before production use.
5. Rate limiting is in-memory (no Redis); acceptable for a single Node process.
6. The file-only sandbox still cannot run `prisma generate` or MySQL; all runtime evidence comes from GitHub Actions.

## Phase 4 — Frontend ✅ (implemented and built; browser integration unverified)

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

Executed since: migrations, seed, API build/boot, the read-only smoke suite and the write-path E2E now pass in CI
(run 47771489867). Still not executed: HTTP calls **from the browser**, phone-viewport QA, non-admin role walkthrough,
and one real Steadfast booking/settlement (CI runs without provider credentials).

## Runtime verification (executed in CI, not in this sandbox)

- `.github/workflows/ci.yml` runs three jobs on every push/PR: web `tsc` + `next build`; API `tsc` + `jest`; and a
  MySQL 8.4 runtime job (`prisma migrate deploy` → `prisma:seed` → `nest build` → boot `dist/main.js` → smoke test).
- `apps/api/scripts/smoke.mjs` logs in with the seeded admin, selects an active store, checks `/auth/me` reflects it, then
  exercises health, auth rejection, every read endpoint, reports, dashboard, settings, roles/permissions, users, audit,
  variant search, courier ping and bad-password rejection; exits non-zero on any failure.
- `apps/api/scripts/e2e.mjs` drives the write path: catalog/product, supplier, purchase with an approved freight cost and
  two partial receipts, order creation with idempotent replay, oversell and cancel guards, dispatch/delivery, return
  receipt/inspection, exchange, inter-store transfer and reporting/audit checks.
- Latest verified run: PR #1 / run 47771489867 — all three jobs green.
- `prisma generate` and MySQL still cannot run in this file-only sandbox, so any further runtime claim must come from CI or
  a real machine.
