# Inventory, transfers, adjustments and WAC

## Canonical custody formula

For one variant, count each owned unit in exactly one physical/custody bucket:

`businessOwnedQty = Σstores(onHand + damaged + awaitingInspection) + courierCustody + transferInTransit`

`available(store) = store.onHand - store.reserved`; reserved is an overlay/subset of onHand and is never added to businessOwnedQty. Store availability is not pooled for fulfillment. A transfer must appear in exactly one in-transit bucket, not both source and destination. Courier-return status does not move custody. Physical receipt moves courier custody to return quarantine. Inspection changes classification to sellable or damaged, not ownership.

The formula is conditional on the schema enforcing mutually exclusive custody. Existing `inTransitOut` is source-side and no explicit in-transit-in field is present; service/read models need a normalized transfer-custody projection before treating this formula as runtime true. Damaged/awaiting inspection columns must also be verified as disjoint from onHand under the ledger.

## WAC

Business-wide weighted average per variant, shared across both physical stores and all owned custody. Reservation and store/courier/transfer moves do not change total WAC quantity/value. Purchase receipt adds owned quantity at approved landed cost; confirmed delivery removes delivered units at the current business average; customer physical return receipt adds owned units using the stored order-item cost snapshot while quarantined. Inspection changes sellability only. **Known cost gap:** the snapshot is captured at order creation, not each delivery tranche, and null snapshots still fall back to current average; do not claim exact original-delivery-cost reversal until corrected. Inventory still owned but damaged remains in the pool until an authorized write-off/disposal removes it. Use DECIMAL/Prisma Decimal (unit cost 20,6), no float. The code path is not MySQL/runtime verified, and historical WAC values from dispatch-time reduction need explicit reconciliation.

## Movement history

Append movement per variant, source/destination custody, store, reference business event, quantity delta/balance snapshot, actor, time and reason. Reservation movements change only reserved overlay. Dispatch moves store to courier custody; delivery decrements courier custody and records sale/COGS; return expected is informational; physical receipt then quarantine; inspection creates disposition movements. Keep adjustments and transfer discrepancy approvals auditable.

## Transfer and adjustment policy

Transfers are financially neutral, no revenue/purchase/expense/profit and no WAC change. Draft → dispatch at source → physical receipt at destination. Variance is a separately approved correction, not a silently altered receipt. High-risk adjustment/write-off/discrepancy requires maker-checker (initiator != approver). Thresholds/categories remain open as `INVENTORY-001`; do not choose production thresholds.

## Current implementation/gap

API has ledger movements, reservations, partial transfer receipt, adjustments and WAC service; product-first inventory projection is in recent refinement. `InventoryBalance` currently has onHand/reserved/damaged/awaitingInspection/withCourier/inTransitOut and movement deltas, but explicit destination transit custody, approval workflow, and delivery-time WAC need reconciliation. Existing UI totals must not sum reservation twice or double-count damaged/quarantine.
