# AGENTS.md — Working Agreement for This Repository

This file is a continuity guide, not the authority for business policy. Read `IMPLEMENTATION_STATUS.md`, `HANDOFF.md`, `docs/business/business-rules.md` and `docs/decisions/OPEN-DECISIONS.md` before work. Where this file or older docs conflict with approved rules, the approved business rules take precedence; record implementation gaps rather than pretending they are done.

## Current implementation baseline (historical evidence)

- Workspace, Prisma schema/initial migration artifacts, API and frontend exist.
- Historical CI run 47771489867 reportedly migrated/seeding MySQL 8.4, built/booted API, smoke-tested and ran E2E. The policy changes approved 2026-12-07 are not covered by that run. See status/handoff for environment-specific details.
- The owner-approved changes captured in `docs/decisions/BUSINESS-POLICY-REVIEW.md` require significant new schema, API, accounting and migration work. Do not call those requirements implemented.

## Non-negotiable rules

1. **Never claim an execution that did not happen.** Distinguish offline schema validation, code tests, actual MySQL migration/runtime, browser QA and live provider verification.
2. **Never invent provider endpoints or payload meanings.** Keep OPEN-014 open until official contract/identity is verified; preserve raw snapshots.
3. **Accounting is approved and required from initial operational release.** Implement double-entry accrual architecture, July–June periods and authorized Admin/Accountant manual journals. Do not invent chart-of-account codes/mappings, tax/VAT, opening balances, charge allocation or other accountant-dependent rules. Unmapped events remain visibly pending/unposted. See `docs/accounting/accounting-requirements.md`.
4. **Money is Decimal.** Database DECIMAL, Prisma Decimal, API strings. Never JS floats for authoritative money; unit/intermediate costs at 6dp.
5. **Stock changes only through the transactional ledger** plus append-only movement/cost evidence. Do not update balances directly.
6. **Never negative available stock.** Available per store+variant=`onHand-reserved`; reservation is an overlay, not a second physical balance. Store scope is not pooled for fulfillment.
7. **Never delete history.** Archive products, append movements/events, preserve snapshots; settlement corrections/reversals retain prior records.
8. **Never silently rewrite SKUs.** `baseSku` immutable once variants exist; preview conflicts; variant SKUs follow `BASE-COLOR-SIZE` where applicable.
9. **Courier status ≠ physical receipt.** Returned goods enter owned quarantine only on physical receipt and become sellable only after inspection.
10. **Settlement multiplicity:** preserve immutable provider payment snapshots; one order may have multiple Payment ID allocations. Existing single-payment implementation is a gap to fix, not policy. Corrections require reasons and history.
11. **Order discount is separate.** Persist/report order-level discount independently; never allocate it to product lines. Historical aggregate discount cannot be split without evidence.
12. **Server owns scope.** Active store from session; `x-store-id` is a consistency check, not authority.
13. **Open decisions stay open.** OPEN-010..014, accountant mappings, tax, provider identity, privacy and high-risk thresholds are not implied approvals.
14. **Phase order:** follow `docs/implementation-plan-operational.md` and `prompts/README.md`; document dependencies and do not claim unfinished UI/runtime work.

## Commands

```bash
pnpm install
pnpm --filter @tasnim/shared build
pnpm --filter @tasnim/api typecheck      # may require network for prisma generate
pnpm --filter @tasnim/api test
pnpm --filter @tasnim/web build
pnpm dev:api
pnpm dev:web

# Offline schema tooling (no Prisma engines needed)
cd apps/api
node scripts/offline-prisma.mjs validate
node scripts/offline-prisma.mjs types
node scripts/offline-prisma.mjs sql
```

Sandbox limitation from the prior environment: no MySQL and no Prisma runtime `index.js`; verify current machine before relying on that note. Offline schema validation is not an applied migration or runtime test.

## Repository map

- `apps/api/src/modules/*` — NestJS domain modules.
- `apps/api/src/common/*` — Prisma, guards, errors, money, audit, store context.
- `apps/api/prisma/schema.prisma` — schema source (baseline 64 models / 29 enums; may change with approved work).
- `packages/shared/src/*` — enums, permissions, SKU/phone/money schemas.
- `apps/web` — Next.js App Router application.
- `docs/` — policy, decision register, domain specifications, architecture and operations.
- `prompts/README.md` — ordered implementation prompts.

## Patterns to follow

- Store-scoped services call `StoreContextService.requireActiveStore(auth)`.
- Permission: `@RequirePermissions('domain.action')`; keys must exist in `packages/shared/src/permissions.ts`.
- Pagination: shared `pageArgs`/`paginate`/`orderBy` helpers.
- Audit every consequential mutation with actor, entity, before/after and reason where required.
- Wrap business changes in transactions; use Prisma transaction types and idempotency for retried events.

## Definition of done

- Relevant unit/integration tests run and are reported exactly.
- `IMPLEMENTATION_STATUS.md`, `HANDOFF.md`, changelog and affected docs updated.
- Schema changes get reviewed additive migration SQL; only claim actual DB execution if executed.
- Explicitly list open policy/provider/accounting decisions and unverified runtime assumptions.
