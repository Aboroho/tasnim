# ADR 0003 — Immutable settlement snapshots, dedicated order columns, corrections

- **Status:** Partially superseded by ADR 0005 (immutable snapshot/correction principles remain accepted; one-allocation-per-order rule is superseded)
- **Date:** 2026-12-06
- **Reconciled:** 2026-12-07

## Context

Steadfast pays merchants in batches identified by a Payment ID. The payout payload includes per-parcel collected COD, charges
and adjustments, but the per-parcel field names are not publicly documented and may change. Duplicate or silent edits to
settled orders would make COD reconciliation untrustworthy.

## Decision

- Fetch a payment by ID; store the **raw response** as an append-only `CourierSettlementSnapshot` with a monotonic version and
  SHA-256 checksum.
- Normalize defensively into `CourierSettlementLine` rows, matching orders by consignment/tracking, then invoice.
- Confirmation allocates each provider line idempotently. **Superseded:** the former one-active-allocation/payment-per-order assumption. Owner-approved policy permits multiple Payment IDs and allocations per order. Preserve every allocation; current `Order` settlement columns are a legacy single-payment summary and cannot be the source of truth after multi-allocation is implemented.
- Re-fetching an unchanged payload is a no-op. Changed data for a confirmed settlement must be retained as a new snapshot/version and routed through explicit review/correction; never overwrite. Exact treatment awaits verified provider contract.
- Corrections require a reason, record before/after in `CourierSettlementCorrection`, mark the previous allocation inactive
  (`supersededAt`) and create a new active allocation. Nothing is deleted.
- Bulk booking is performed as individual provider calls because the published bulk payload is not stable enough to trust.

## Consequences

- The database always contains the provider's exact words plus our interpretation.
- Mistakes are fixable without losing history.
- Some payloads may arrive unmatched; the UI requires an explicit decision (correct or allow unmatched) before confirming.
- Field aliases must be revisited after the first real payout; this is documented as an open verification item.
