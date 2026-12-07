# Implementation prompt 02 — Inventory, movements, transfers and adjustments

Read `AGENTS.md`, `IMPLEMENTATION_STATUS.md`, `HANDOFF.md`, `docs/business/business-rules.md`, `docs/decisions/OPEN-DECISIONS.md`, `docs/decisions/BUSINESS-POLICY-REVIEW.md`, `docs/modules/inventory.md`, `docs/accounting/accounting-requirements.md`, ADR 0002, Prisma schema, ledger/cost services and this prompt. Verify current code and do not rely on prior status claims.

## Dependencies and approved invariants

- Catalog variants are the only transaction units. Each store balance is independent; WAC is business-wide per variant and includes every business-owned custody state.
- Available per store = sellable on-hand minus reserved overlay. Never add reserved a second time. Sellable availability is never netted across stores.
- Store stock → courier custody at dispatch; delivery transfers ownership and is the sale/COGS point. Transfer moves custody and leaves total quantity/value/WAC unchanged. Physical returns re-enter the owned WAC pool with original dispatch-cost evidence at physical receipt, but are not sellable until inspected.
- Damaged/missing/disposed stock requires explicit approved movement. Never directly overwrite balance. All write transactions use conditional updates/locking and immutable movement/cost evidence.
- High-risk adjustment/write-off/transfer discrepancy has maker-checker approval; initiator cannot approve self. Threshold/category definition is OPEN; no hard-coded threshold.

## Work

Build the store/business-wide inventory projections, expandable base-product/variant UI, full movement history with references/user/time/reason, transfer draft→dispatch→receive with explicit in-transit custody, discrepancy review/approval, adjustment create→approval→apply and cost integration. State each disjoint custody bucket and formula. Make parent totals complete before parent-level pagination; include historical inactive variants when they hold stock. A transfer cannot be treated as purchase/sale/expense/profit.

## Tests

Store isolation; parent sums all children across page edges; availability formula; reservation overlay; transit/courier/quarantine transitions without double count; dispatch does not deplete WAC; delivery does; return receipt/restock policy and original cost snapshot; transfers neutral; adjustment maker-checker and self-approval denial; oversell/negative guards; concurrent update behavior. Use unit tests and real DB tests only when possible.

## Completion

Schema/migration docs, API/UI docs, permission definitions, changelog, status/handoff. State generated DDL vs actual applied migration honestly. Next: `prompts/03-purchasing.md`.
