# Customers, orders, deliveries, returns and exchanges

## Customer and order snapshots

Search customer by phone; warn likely duplicate and let staff choose; never auto-merge by name. Capture primary/alternative phone, name, address, district, area/upazila, landmark and notes. Preserve snapshot on order even if customer directory later changes. OPEN-012 governs retention.

Order includes ID/sequence (OPEN-010), date, creator, optional assigned employee (OPEN-011), channel, one fulfillment store, customer snapshot, internal/courier note, external reference and variant lines. One store fulfills all lines. New state Pending; internal, fulfillment, courier and settlement states are separate.

## Price snapshot and order totals

Line snapshots preserve product/variant IDs, product name, SKU/attributes, unit selling price, quantity, line discount and net line amount. Product subtotal after line discounts remains a distinct amount. Order-level discount is a separate stored amount. Never allocate it to line discounts or silently modify line historical values. Preserve shipping, packaging, COD, other charges, paid amount and final collectable separately. Tax/charge treatment stays open.

## Reservation/editing

Transactional reservation per selected store/variant at create; available=`onHand-reserved`. Physical stock unchanged. Roll back order and reservations atomically on failure. No automatic reservation expiry/release beyond approved OPEN-010. Before dispatch authorized staff may edit lines and recalculate reservations; after dispatch preserve original line, movement and event; use explicit correction/reconciliation only.

## Fulfillment and delivery

Partial dispatch prohibited; dispatch all lines in one physical handover event. Booking is not handover. Delivery outcomes are per-line quantities and append-only events. Partial delivery supported. Confirmed delivered quantity alone triggers sale/COGS event under approved mappings; dispatch/reservation/undelivered status does not.

Separate delivered, refused, customer-returned after delivery, courier-return-expected, physically-received, inspected, accepted/sellable, damaged/unsellable. Courier status does not prove physical receipt. Returns preserve historical delivery and original dispatch cost.

## Exchange

Link original order and return item; preserve original sale. Create a separate replacement order with its own fulfillment store/reservation/dispatch/delivery. Record explicit difference payable/refundable. Never mutate original sale to appear exchanged.

## Current gaps

Existing API covers order/reservation/dispatch/delivery/return/exchange basics. The 2026-12-07 implementation adds nullable `Order.orderDiscount` for new orders; historic rows remain NULL because their split is unknown. Repricing a legacy order now requires an explicit reviewed order discount; no historical line values are rewritten. Bulk order form is absent. Customer schema lacks detailed locality. Status/order identifier/expiry decisions remain open. Delivery-time WAC reduction is implemented in code but awaits database-backed runtime verification; delivered unit cost uses current business WAC at delivery.
