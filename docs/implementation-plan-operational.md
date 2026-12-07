# Operational implementation plan and dependency graph

Date: 2026-12-07. This plan reconciles the owner-approved policy with repository code and avoids claiming implementation that is only specified.

## Current platform verified in source

Next.js 15 App Router frontend, NestJS 11 REST API under `/api/v1`, TypeScript/pnpm workspace, Prisma 6/MySQL 8 schema (current offline validation: 71 models, 35 enums), shared permission/money/SKU package. Existing modules cover catalog, variant SKU/attributes, store inventory ledger and WAC, transfers, adjustments, suppliers/purchases/partial receipts/landed costs, customers, orders/reservations/delivery, returns/inspections, exchanges, Steadfast bookings/settlements, reports/dashboard, roles and audit. Existing web app has 24 routes. This is a foundation, not proof of compliance with the 2026-12-07 approved changes.

## Key reconciled discrepancies

- Old docs prohibit accounting; owner now mandates double-entry accrual from initial release.
- Current branch adds nullable dedicated `Order.orderDiscount` for new records; legacy rows remain unknown/NULL and no decomposition was performed. MySQL migration is not applied.
- Current branch now reduces WAC on confirmed delivery and re-adds customer-return WAC at physical receipt. The existing implementation's historical ledger still reflects dispatch-time reductions, and return-cost linkage/snapshot timing remains imperfect; no reconciliation migration was performed.
- No explicit inbound transfer custody bucket in balance schema, requiring an exact-once custody model review.
- No demonstrated maker-checker approval for high-risk stock adjustments/discrepancies.
- No supplier invoices/payments/allocation tables or workflows.
- Customer address fields lack district/upazila/area/landmark as first-class values.
- Settlement code/schema now allow multiple active allocations per order and derive the legacy summary from allocation history; the additive migration and concurrent transaction behavior remain unverified against MySQL.
- Product and variant schema lack some approved field distinctions (slug, tags, SEO, variant discount/weight/tracking configuration).
- A dedicated bulk order-entry UI is absent even though API bulk create exists.
- Provider per-line stable identity/field meanings remain OPEN-014.

## Dependency-aware phases

### Phase 0 — Decision register and accounting contract (prompt 00)
Current branch implements Account/Period/Event/Journal and PostingRule schema; balanced draft/post APIs; Admin/Accountant guards; period close checks; idempotent source events for several operations; gated effective-dated posting-rule drafts/activation and processing; and reversal draft/post workflow. Focused unit tests exist. A permission-aware review screen now surfaces periods/accounts/rules/events/journals and supports fiscal-year creation, event processing, journal posting and reversal-draft creation. Remaining: account/rule/manual-journal configuration forms, ledger reports, plus DB runtime/concurrency verification. No unknown account/tax mappings are activated; an Accountant must supply mappings/opening balances/tax policy before operational events can post.

### Phase 1 — Catalog (prompt 01)
Typed product/variant metadata, SKU/combination constraints, safe archive/migration, inherited prices and expandable parent-first UI. Independent of ledger posting.

### Phase 2 — Inventory custody and approvals (prompt 02)
Document disjoint buckets and exact formulas; fix custody tracking, WAC lifecycle (dispatch vs delivery, return receipt vs inspection), maker-checker approval; retain immutable ledger and conditional updates. Requires targeted additive migration and historical reconciliation design.

### Phase 3 — Purchasing and supplier liabilities (prompt 03)
PO/receipts/landed-cost remain separate; invoices match multiple receipts; supplier payment allocations. Integrate accounting events but keep AP/expense mappings pending until accountant-approved.

### Phase 4 — Customers and order lifecycle (prompt 04)
Granular contact/address snapshots, bulk entry, separate discounts, reservations and event lifecycle; deliver-only revenue/COGS events; return/exchange-linked reversal/replacement flow.

### Phase 5 — Courier settlement (prompt 05)
Multiple allocations/order, stable provider line identity (after verification), immutable snapshots, idempotency, matching/review/corrections; settlement accounting event gated by mapping.

### Phase 6 — Dashboard/report/navigation (prompt 06)
Backend-authoritative scope/metrics, operational versus posted accounting, full responsive nav/reports/exports.

### Phase 7 — Migration and runtime acceptance
Create reviewed additive migrations and a pre/post data reconciliation report. Run on a disposable MySQL 8 database: schema deploy, seed, migrate, integrity checks, concurrency tests, smoke + E2E. Then browser/phone and permission-role walkthrough. Live Steadfast only with approved credentials and test procedure. Environment in this sandbox has no MySQL and native Prisma runtime generation is blocked; schema validation is not migration verification.

## Release gates

1. No WAC/accounting production posting before ownership/cost/event policy and accountant mapping are reviewed.
2. No irreversible historical recalculation/backfill without source reconciliation and owner/accountant sign-off.
3. Every stock event is atomic with movement and cost evidence; every journal event idempotent.
4. Every open decision remains configurable/unposted until approval; no assumed privacy retention or high-risk threshold.
5. UI follows same source-of-truth API, stores scope server-side, displays no client-derived authoritative financial calculations.
6. CI green is labeled with exact commit and coverage; browser/host/provider evidence separate.

## Prompt sequence

`prompts/00-accounting-foundation.md` → `01-catalog.md` → `02-inventory.md` → `03-purchasing.md` → `04-orders.md` → `05-settlements.md` → `06-dashboard-reports-navigation.md`.
