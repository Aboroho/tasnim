# Implementation prompt 03 — Purchasing, receipts, landed costs and supplier management

Read project continuity files, `docs/business/business-rules.md`, open decisions and policy review, `docs/modules/purchasing.md`, accounting requirements, Prisma schema, existing purchase/supplier services/controllers/UI/tests and this prompt.

## Dependencies and constraints

Depends on catalog, inventory ledger/WAC custody and accounting event foundation (`prompts/00-accounting-foundation.md` through `02-inventory.md`).

- PO alone changes neither inventory nor supplier payable nor accounting balance.
- Physical receipt captures actual variant quantity, store, time/receiver and actual cost; partial/multiple receipts supported. Only business-owned received stock changes inventory/WAC.
- Supplier invoice is separate and may match multiple partial receipts. Supplier payment is a different domain from customer/courier settlement; allocations and unallocated balance are explicit, immutable/audited.
- Direct additional cost assigned to a line; shared landed cost defaults to extended purchase value; alternative basis requires explicit selected basis/reason. Only approved inventory costs enter WAC; others are expenses.
- Do not invent AP/GRNI/tax/account mappings. Keep posting pending until accountant-approved mapping is configured.

## Work

Supplier create/list/detail/status/history; PO create/edit/confirm/cancel with destination store, expected date/ref and optional estimate; product-first expandable variant selection; multiple receipts with outstanding quantity and over-receipt guard; landed cost record/approval/allocation; supplier invoice and receipt matching with variance/duplicate review; supplier payments with explicit allocations and unapplied amount; mobile/desktop pages and audit history.

## Tests

PO no stock/AP; partial/multiple receipt, over-receipt rejection; actual cost vs estimate; approved landed-cost value/quantity/equal/direct allocation and cent residual; WAC only on receipts; invoice matching across receipts and duplicate/variance handling; payment allocation/unallocated balances; event/posting idempotency and pending mapping; authorization/store scope.

## Completion

Update API/schema/migration and purchasing/accounting docs, changelog, status/handoff. No MySQL success claims unless performed. Next: `prompts/04-orders.md`.
