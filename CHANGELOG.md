# Changelog

All notable changes to this project are documented here. Format follows a simplified Keep a Changelog; the project is
pre-1.0 and phases are the release boundaries.

## [Unreleased]

### Implemented — approved policy alignment (2026-12-07)

- Added nullable `Order.orderDiscount`; new orders persist the distinct amount. Legacy orders remain NULL rather than receiving guessed splits, and repricing requires a reviewed explicit amount.
- Moved WAC quantity/value reduction from physical dispatch to confirmed delivery. Customer returns re-enter the owned WAC pool on physical receipt, while inspection changes only sellability. Cost-snapshot limitations are documented; runtime/migration verification remains pending.
- Allowed multiple active settlement allocations per order. Allocation corrections append new rows, and the legacy order summary is re-derived from active allocations; a singular Payment ID/batch is null when multiple apply.
- Added the accounting foundation: account/period/event/journal and posting-rule schema, Admin/Accountant permissions and default role, balanced manual draft/post API, July–June period creation/close guard, accountant-gated effective-dated posting-rule configuration/activation and event processing, and linked reversal draft/post behavior. Idempotent pending events are wired to delivery, purchase receipt, physical return receipt and courier settlement confirmation/correction. No chart/mappings were seeded; a permission-aware accounting review workspace now surfaces accounts, periods, rules, pending events and journals, while configuration forms and accounting reports remain incomplete.
- Added three additive migration files (order discount, multi-allocation history, accounting foundation including posting rules). None has been applied to MySQL.
- Added decimal allocation-summary and balanced-journal tests. API offline schema/type checks, API typecheck/unit tests, and web typecheck/build executed; no MySQL migration/runtime, concurrency, browser or live courier tests.

### Documentation — approved policy reconciliation (2026-12-07)

- Added approved business rules, reconstructed open-decision register, code/policy reconciliation, accounting requirements and dependency-aware operational implementation plan. Replaced stale "no accounting" and single-allocation policy guidance while preserving earlier implementation facts as explicitly labeled gaps.
- Recorded owner approval for accrual double-entry accounting from initial release (with accountant-approved mappings only), July–June year, business-owned WAC custody and delivery-time sale/COGS, separate order-level discount, and multiple Payment ID allocations per order.
- Updated ADRs, database/architecture/domain/operations docs and root continuity docs to identify superseded rules and unsafe historical data assumptions. No BRD was modified or recreated; no original BRD checksum was available in the repository.
- Added six self-contained operational implementation prompts plus the accounting-foundation prerequisite and updated prompt index. The prompt sequence ends with dashboard/report integration.
- No application code, Prisma schema, migration or business data was changed in this documentation phase. Policy-related implementation gaps remain; see `docs/decisions/BUSINESS-POLICY-REVIEW.md`.

### Changed — Application workflow redesign (2026-12-07)

- Added the implementation assessment and plan at `docs/implementation-plan-redesign.md`; confirmed the existing schema and approved stock/money rules can be retained without a destructive migration.
- Reorganized permission-filtered navigation into Overview, Orders, Catalog, Purchasing, People, Payments, Insight and Administration. Returns, exchanges and courier are no longer top-level destinations; their existing screens remain available from operational flows and direct routes.
- Rebuilt the product list as a responsive base-product parent table with lazy-loaded, expandable variant rows and variant-level status, SKU, attributes, inherited/overridden price, store availability and edit actions.
- Added `GET /inventory/products`, a store-scoped parent-first inventory projection. It sums variant balances before product pagination and returns per-variant balances beneath the parent; existing ledger-based variant adjustments and history remain intact.
- Inventory now displays parent totals with an expandable child table on desktop and variant cards on mobile. Labels distinguish aggregated parent totals and retain variant-level actions.
- Added an idempotent `POST /settlements/sync?page=N` provider sync path. It reads the documented payments list, validates IDs, fetches detail snapshots using the existing provider contract, and returns created/unchanged/updated/failed counts. Payment allocation remains review-and-confirm; unmatched lines are not automatically applied.
- Renamed the settlements workspace to Payments and added distinct “Sync payments” and “Add payment ID” actions. Added parent/variant reveal motion with reduced-motion support and mobile/table alignment refinements.
- No database schema, historical records, inventory costing, provider endpoint contract, or irreversible stock rules changed.

### Added — Phase 4 (frontend)

- Next.js 15 App Router application in `apps/web`: permission-aware responsive shell, login with store switching,
  dashboard, products (list/detail/archive/create with generated attribute-matrix SKUs and uploads), inventory
  (balances/movements/adjustments/transfers), purchases with partial receiving, orders (create/list/detail/edit,
  dispatch, delivery outcomes, courier booking, CSV export), returns with inspection, exchanges, courier tracking,
  settlements with fetch/confirm/ignore, customers, reports and settings (stores, users, JSON settings).
- Typed API client with CSRF/store headers, 401 redirects, pagination and validation-error mapping.
- Catalog setup (categories/brands/attributes), suppliers, roles/permission matrix and audit trail screens; variant
  editing; store/user editing; purchase landed-cost add/approve; settlement line corrections; bulk courier booking from
  the order list; `GET /variants/search` for zero-stock catalog search in purchasing.
- Runtime verification tooling: `apps/api/scripts/smoke.mjs` + `pnpm smoke`, and GitHub Actions CI with a MySQL 8.4
  service that migrates, seeds, boots and smoke-tests the API and builds the web app.
- Frontend verification executed: `tsc --noEmit` and `next build` both exit 0 (24 routes).
- Runtime verification executed in CI (PR #1, run 47771489867): MySQL 8.4 `migrate deploy`, seed, `nest build`, API boot,
  the HTTP smoke suite and the write-path E2E all pass.
- `apps/api/scripts/e2e.mjs` + `pnpm test:e2e`: catalog/product creation, supplier, purchase with an approved freight cost
  and two partial receipts, order with idempotent replay, oversell/cancel guards, dispatch/delivery, return and
  inspection, exchange, inter-store transfer and report/audit assertions over HTTP.
- Unit coverage for the shared SKU normalization, BD phone, money formatting and order-transition rules.

### Fixed — Phase 4 runtime findings

- Multi-store login left `activeStoreId` empty (the seeded admin belongs to two stores), so every store-scoped endpoint
  answered `428 ACTIVE_STORE_REQUIRED`. The web login now switches to the default/first store before redirecting, the
  auth provider heals a restored session the same way, and the smoke test selects a store and asserts `/auth/me`.
- `GET /reports/sales` returned `500 DATABASE_ERROR`: the daily/monthly series passed `DATE_FORMAT`'s pattern through
  `Prisma.raw`, producing invalid SQL. The pattern is now a bound parameter.
- CI annotations now surface the exception stack from `api.log`, and smoke failures print the error code/message, not
  just the HTTP status.
- Order creation ignored `orderDiscount`, `shippingCharge` and `packagingCharge`, storing a total and COD amount without
  them; charges now flow through `computeOrderTotals`, and editing items preserves existing charges unless overridden.

### Added — Phase 3 (API)

- Complete NestJS API across auth, users/roles, stores/employees, catalog, inventory (ledger + WAC + transfers), suppliers,
  purchases with partial receiving and landed-cost allocation, customers, orders with item-level delivery outcomes, returns
  and inspection, exchanges, Steadfast courier adapter, Payment-ID settlements with immutable snapshots and corrections,
  reporting, dashboard, audit, settings and uploads.
- Session cookie auth with CSRF protection, RBAC permission guard, active-store scoping, global validation envelope,
  request IDs, rate limiting and Swagger documentation.
- Idempotent seed (`prisma/seed.ts`): permissions, five role templates, two stores, sales channels, catalog reference data,
  business settings, courier provider, optional demo product.
- Offline Prisma tooling (`scripts/offline-prisma.mjs`) producing schema validation, client types and DDL without Prisma
  engine binaries.
- Unit tests for money/decimal arithmetic, order pricing, settlement normalisation and courier status mapping (14 tests).

### Added — Phase 2 (database)

- Prisma schema with 64 models / 29 enums, including dedicated courier settlement columns on `Order`, immutable
  `CourierSettlementSnapshot`, settlement lines/allocations/corrections, append-only inventory and WAC ledgers, and
  `DocumentSequence`/`IdempotencyRequest` support.
- Initial migration SQL.

### Added — Phase 1 (workspace)

- pnpm monorepo, shared package (`@tasnim/shared`) with permission catalog, SKU/phone rules, money helpers and Zod schemas.

### Fixed

- Money rounding helpers previously mis-scaled `round()`/`divide()` results; caught by unit tests and fixed.
- Offline-generated Prisma client types resolved through a compatibility import map and tsconfig path mapping.

### Not yet verified

- MySQL migration/seed execution, API boot, browser/HTTP integration, phone-viewport QA, non-admin role walkthrough and
  Steadfast live calls. The frontend compiles and builds but has never talked to a running API. See
  `IMPLEMENTATION_STATUS.md`.
