# ADR 0002 — Conditional stock updates, append-only ledger, business-wide WAC

- **Status:** Accepted
- **Date:** 2026-12-06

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
3. Cost is business-wide weighted average (`VariantCost`). Purchases and accepted returns change the average; dispatch
   reduces quantity at the current average. Every change writes `VariantCostLedgerEntry`.
4. Transfers move stock through `inTransitOut` on the source and `inTransit` semantics on the destination balance, with
   explicit dispatch and receive steps and discrepancy permission.

## Consequences

- Concurrency-safe: two orders cannot both reserve the last unit.
- Full auditability: every balance is explainable from movements.
- Slightly more rows and writes per operation; acceptable at this scale.
- Courier statuses cannot silently mutate stock; human actions create movements.
