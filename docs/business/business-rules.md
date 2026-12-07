# Approved business rules

**Authority:** owner-approved rules supplied on 2026-12-07. This document supersedes conflicting older implementation notes. A stated approval changes policy; it does not prove that code or a database migration implements it.

## Business and rollout

- The business imports and sells women's shoes and bags in Bangladesh; base currency is BDT.
- Initial sales channels: Facebook, Website, Offline. Existing additional configured channels may remain for historical compatibility; adding policy or integrations for more channels requires review.
- Two physical stores have independent stock. Product catalog, customers and variant WAC are business-wide. Every order is fulfilled from one store; split fulfillment is prohibited.
- Initial hosting is Hostinger Business Web Hosting/shared hosting. Keep Next.js + NestJS + Prisma/MySQL portable; do not make Docker, Redis, WebSockets, a permanently running worker, root access or custom system services mandatory. hPanel cron/database-backed retry may be used where needed.

## Inventory, custody and valuation

### Quantities and formulas

- Quantities are variant-specific. Base-product inventory is a sum over its variants, never an independent base-product balance.
- `reserved` is an overlay on store sellable physical stock. `available(store, variant) = onHand(store, variant) - reserved(store, variant)`. Reservation is not a second physical quantity and is never added to business-owned quantity.
- Store available stock is never combined across stores for an order. A store's positive `available` amount is the sellable quantity for that store.
- At any instant, business-owned quantity is represented exactly once across custody/location states: store `onHand` (including its reserved subset) + damaged/unsellable + return quarantine/awaiting inspection + courier custody + transfer in transit. These are disjoint custody buckets except `reserved`, which is explicitly a subset overlay on `onHand`. Do not add `reserved` again. Do not count source and destination copies of a transfer simultaneously.
- Courier return status is informational: returned goods remain in courier custody until physical receipt. On receipt they move from courier custody to return quarantine; inspection then moves accepted items to store sellable stock or rejected/damaged items to the unsellable state.
- A damage/missing/disposal classification is not a sellable quantity. If the business no longer owns a missing, destroyed or disposed unit, record its authorized write-off movement; do not silently delete it.
- **Implementation gap:** the current schema has `onHand`, `reserved`, `damaged`, `awaitingInspection`, `withCourier`, and `inTransitOut`, but no explicit incoming-transfer custody bucket. The future schema/service must make transit custody attributable exactly once, including partial transfers and discrepancies. Confirm the exact migration shape in the inventory implementation; do not fabricate duplicate stock to fit the UI.

### Movement rules

- All stock changes are immutable movements performed through a transactional ledger; never edit a balance directly.
- Order creation reserves stock transactionally; it does not reduce physical stock or recognize a completed sale.
- Reservation overlay decreases sellable availability only. Never allow negative available stock. Release/expiry policy remains OPEN-010.
- Full-order physical handover is one all-items dispatch operation; partial dispatch is prohibited. Dispatch moves custody from the store to courier/in-transit and does not itself recognize revenue or COGS.
- Confirmed delivery is the completed sale event for delivered quantities. Undelivered quantities are not completed sales. Preserve delivery, refusal, return-expected, physical receipt and inspection as distinct events.
- Transfers remove stock from the source and add it at the destination only on the corresponding dispatch/receipt custody events. They are financially neutral and do not change business-wide WAC.
- High-risk adjustments, write-offs and transfer discrepancies require approval. Initiator cannot approve their own high-risk transaction. No production threshold is authorized; leave threshold configuration pending/owner-controlled and do not hard-code one.

### WAC

- One business-wide weighted average cost per variant, shared across stores.
- WAC inventory quantity/value includes all business-owned custody states: both stores, transfer transit, courier custody, return quarantine and damaged stock while it remains owned. A custody move does not add/remove WAC quantity/value.
- Reservations are overlays and do not affect WAC.
- Purchase receipt adds only quantities actually received and owned at approved inventory cost; a purchase order does not.
- Transfer does not change WAC. Dispatch from a store to a courier does not remove business ownership and therefore must not reduce WAC. Confirmed delivery removes delivered quantity/value from inventory and recognizes COGS at its approved cost basis.
- A valid physically returned unit preserves its original dispatch cost and linked reversal evidence. Physical receipt returns it to business-owned inventory/quarantine at that historical cost basis; inspection controls sellability, not whether the returned item exists in the owned-asset WAC pool.
- The precise cost/ledger reversal treatment for a lost, damaged, partially refunded or later-returned unit must preserve the original event and be explicitly represented. No current-average substitution may erase the original dispatch cost evidence.

## Purchasing

- A purchase order alone creates neither inventory nor supplier payable nor inventory accounting entry.
- Physical receipt records actual quantities, destination store, date, receiver, variant-level actual cost and discrepancy. Partial receipts and multiple receipt records are supported. Stock/WAC change only on actual receipt of stock owned by the business.
- Supplier invoices are separate records and can match one or more partial receipts. Invoice mismatch, duplicate suspicion and unmatched quantities are visible and audited.
- Supplier payments are separate from courier settlements and customer payments. Allocation to invoices is explicit, many-to-many as needed, transactional and auditable. Unallocated amount remains visible.
- Additional landed costs remain separate from product purchase price. Directly attributable cost is assigned to the relevant purchase line. Shared landed cost uses extended purchase value by default; another basis may be explicitly chosen when justified.
- Only approved inventory costs enter WAC; other costs are expenses. Exact expense/capitalization account mappings require accountant approval.

## Customers and orders

- Search existing customers by phone. Warn about possible duplicate phones; do not auto-merge on name. Order snapshots preserve the supplied customer identity/address as-of the transaction.
- One order, one fulfillment store, multiple variant lines; no split fulfillment.
- New orders begin Pending. Internal order state, fulfillment state, courier/provider state and settlement state are separate concepts.
- Before physical dispatch, authorized users may edit lines and totals, revalidating stock/reservations transactionally. After dispatch, preserve original lines/events; only controlled, authorized, audited corrections that reconcile physical/courier records are allowed.
- Partial delivery and partial returns are supported. Partial dispatch is not.
- These remain distinct: delivered; refused/not accepted; customer return after delivery; courier return expected; physically received; inspected; accepted/sellable; damaged/unsellable. Courier status never proves physical receipt.
- Exchange is a new, linked transaction with its own store, reservation, dispatch and delivery events. Preserve original sale and explicitly record the amount payable/refundable.

## Discounts, charges and monetary presentation

- Store line unit selling price and line-level discount on the line snapshot.
- **Order-level discount is a distinct order-level economic component.** Keep it separate from line discount in storage, UI, financial summaries, reports and accounting events. Never allocate it to lines, proportionally or otherwise; never change a historical line value to absorb it. Any future allocation needs separate owner approval.
- Example: Product A 2,000 + Product B 3,000 = 5,000 product subtotal; line discount 0; order discount 500; net product consideration 4,500. Neither line is rewritten.
- Preserve product subtotal, line-level discounts, order-level discount, shipping, packaging, COD, other charges and final collectable separately. No tax treatment or shipping/packaging allocation is approved.
- Money is MySQL DECIMAL/Prisma Decimal; transaction posting and BDT presentation use 2dp. Cost/unit-WAC and intermediate calculations retain higher precision (current project design 20,6 unless accountant/engineering approve a justified change). Never use binary floating point for authoritative money/cost arithmetic.

## Accounting (approved scope)

- Double-entry accounting is required from the initial operational release; use accrual accounting and a July–June financial year.
- Approved business events generate accounting events automatically once the applicable mapping is accountant-approved and active. A manual journal feature is restricted to authorized Admin/Accountant users, balanced, reasoned, period-checked and audited.
- Every journal must balance after currency rounding. Posted journals are immutable; correction is reversal/adjustment with an audit trail.
- Recognize delivered product consideration and delivered COGS on confirmed delivery for delivered quantities only. Order creation, reservation, booking and courier status do not constitute delivery.
- Courier receivable and courier settlement are different events/balances. Customer payment, courier collection/settlement, supplier payment, and business cash/bank transaction are distinct.
- Do not invent account numbers/mappings, tax/VAT treatment, shipping/packaging/other-charge allocations, import duties/capitalization beyond approved cost policy, or opening balance policies. Keep event processing safely unposted/pending configuration until accountant-approved mappings are configured; never fabricate a balanced journal with guessed accounts.

## Courier settlements

- Preserve immutable raw provider snapshots and separate normalized records.
- Payment ID can contain multiple provider lines/orders, and one order may be allocated across multiple Payment IDs or lines. Allocation is explicit and auditable; unmatched/ambiguous/conflicting records are not silently applied.
- Refetch is idempotent. Corrections append history; do not erase earlier allocations/snapshots.
- Verify official Steadfast contract, field meanings, pagination and a stable provider-line identity before depending on field aliases or identity assumptions (OPEN-014).

## Access and audit

- The server resolves active store and authorized store scope. Client-supplied store IDs never widen permission.
- Every consequential mutation records actor, timestamp, entity/reference, before/after where relevant, and reason where required.
- Privacy/retention rules remain OPEN-012; collect and expose only data needed for an approved operation.

## Supersession and implementation note

These 2026-12-07 approved decisions supersede contradictory historic prose such as "no accounting", one active settlement per order, WAC reduction on dispatch, and allocated order-level discounts. Existing implementation/migration notes describe current code, not policy approval. See `docs/decisions/BUSINESS-POLICY-REVIEW.md` for gaps and `docs/decisions/OPEN-DECISIONS.md` for unresolved choices.
