# AGENTS.md — Working Agreement for This Repository

This file is for any coding agent (or human) continuing the build. Read `IMPLEMENTATION_STATUS.md` and `HANDOFF.md` first.

## Current phase

- Phase 1 (workspace) ✅
- Phase 2 (database definition) ✅ — schema and SQL written, **never migrated**
- Phase 3 (API) ✅ — code complete, `tsc` clean, 14 unit tests passing; **never booted**
- Phase 4 (frontend) ✅ implemented (24 routes) and `next build` verified — runtime integration is the **next task**
  (CI workflow + `apps/api/scripts/smoke.mjs` are ready), see `HANDOFF.md`

## Non-negotiable rules

1. **Never claim an execution that did not happen.** If MySQL, `nest build`, HTTP calls, Steadfast or browser QA were not
   run, say so in status docs and summaries.
2. **Never invent provider endpoints or payloads.** Steadfast paths/payloads are in `docs/integrations/steadfast.md`; unknown
   payout fields are normalised defensively and preserved raw.
3. **No accounting.** No journals, ledgers, trial balance, P&L or financial statements. Only operational money fields and
   reports.
4. **Money is Decimal.** Database `DECIMAL`, Prisma `Decimal`, API strings. Never JS floats. Unit costs at 6dp.
5. **Stock changes only through the ledger.** `InventoryLedgerService` + movement row. Never update balances directly.
6. **Never negative available stock.** Conditional SQL; `INSUFFICIENT_STOCK` on failure.
7. **Never delete history.** Archive products, supersede allocations, append movements/audit. No hard deletes with references.
8. **Never silently rewrite SKUs.** `baseSku` immutable once variants exist; preview conflicts; variant SKUs follow
   `BASE-COLOR-SIZE`.
9. **Courier status ≠ physical receipt.** Returns restock only after receive + inspect.
10. **One settlement per payment; one active allocation per order.** Corrections only, with a reason.
11. **Server owns scope.** Active store from the session; `x-store-id` is a consistency check, not authority.
12. **Phase order.** Do not start frontend work until the API for that area exists and is documented.

## Commands

```bash
pnpm install
pnpm --filter @tasnim/shared build
pnpm --filter @tasnim/api typecheck      # runs prisma generate (needs network)
pnpm --filter @tasnim/api test
pnpm --filter @tasnim/web build      # next build, 24 routes
pnpm dev:api
pnpm dev:web

# Offline schema tooling (no Prisma engines needed)
cd apps/api
node scripts/offline-prisma.mjs validate
node scripts/offline-prisma.mjs types
node scripts/offline-prisma.mjs sql
```

Sandbox note: there is no MySQL and no Prisma runtime `index.js`; only the generated `.d.ts` exists. Type-check with
`./node_modules/.bin/tsc -p tsconfig.json --noEmit` from `apps/api`, and keep unit tests free of database access.

## Repository map

- `apps/api/src/modules/*` — one folder per domain: dto, service, controller(s), module.
- `apps/api/src/common/*` — prisma, guards, errors, decorators, money, pagination, audit/sequence/store-context.
- `apps/api/prisma/schema.prisma` — source of truth for data (64 models / 29 enums).
- `packages/shared/src/*` — enums, permissions, SKU/phone/money schemas.
- `docs/*` — business, architecture, database, API, frontend, security, deployment, integrations, operations, ADRs.
- `apps/web` — Next.js app; currently only `package.json`.

## Patterns to follow

- Store-scoped service method: `const storeId = this.storeContext.requireActiveStore(auth);`
- Permission: `@RequirePermissions('domain.action')`; keys must exist in `packages/shared/src/permissions.ts`.
- Pagination: `pageArgs`/`paginate`/`orderBy` from `common/dto/pagination.dto.ts`.
- Audit: `this.audit.recordAuth(auth, { action, entityType, entityId, before, after })`.
- Errors: `Errors.validation/conflict/notFound/forbidden/insufficientStock` from `common/errors`.
- Transactions: wrap multi-step writes; use `Tx` from `Prisma.TransactionClient`.

## Definition of done for a phase

- Code type-checks and relevant unit tests pass.
- `IMPLEMENTATION_STATUS.md` and `HANDOFF.md` updated with executed commands and outputs.
- `CHANGELOG.md` entry added.
- Any new external integration documented in `docs/integrations/`.
- Explicit "not verified" list maintained.
