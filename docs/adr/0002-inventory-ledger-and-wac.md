# ADR 0002 — Conditional stock updates, append-only ledger, business-wide WAC

- **Status:** Partially superseded by ADR 0005 (ledger/conditional update principles remain accepted; old WAC timing is superseded)
- **Date:** 2026-12-06
- **Reconciled:** 2026-12-07

## Context

Overselling and unexplainable stock differences are the biggest operational risks. Stock exists per store, but the owner
wants one cost per variant across the business for margin reporting.

## Decision

1. Stock balances are stored per **store + variant** with separate `onHand`, `reserved`, `damaged`, `awaitingInspection`,
   `withCourier`, `inTransitOut`. `available` is derived (`onHand - reserved`), never stored.
2. Every change goes through `InventoryLedgerService`, which:
   - ensures the balance row exists (`INSERT IGNORE`),
   - performs a **conditional UPDATE** with guards (`onHand >= qty`, `withCourier >= qty`, …),
   - fails with `INSUFFICIENT_STOCK` when zero rows change,
   - writes an append-only `InventoryMovement` with deltas and after-balances.
3. Cost is business-wide weighted average (`VariantCost`) across all business-owned custody. Purchase receipt adds owned stock; store/courier/transfer custody moves do not change WAC; confirmed delivery removes delivered quantity at its approved cost basis. Physical return receipt restores the original dispatch cost into owned quarantine; inspection changes sellability only. Each change writes immutable cost evidence. The prior dispatch-time reduction/accepted-inspection return treatment is superseded by ADR 0005 and remains an implementation gap.
4. Transfers have explicit dispatch and receipt steps. Baseline schema represents source-side `inTransitOut`; an exact-once explicit transfer-in-transit projection/schema treatment remains to be implemented/reconciled. Discrepancy approval policy requires maker-checker for high-risk cases; threshold/category remains open, with no hard-coded value.

## Consequences

- Concurrency-safe: two orders cannot both reserve the last unit.
- Full auditability: every balance is explainable from movements.
- Slightly more rows and writes per operation; acceptable at this scale.
- Courier statuses cannot silently mutate stock; human actions create movements.
