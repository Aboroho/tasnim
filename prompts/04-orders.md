# Implementation prompt 04 — Customers, orders, delivery, returns and exchanges

Read project continuity files, approved rules, decision register, policy review, `docs/modules/orders.md`, inventory and accounting specs, current Prisma/Nest/Next order/customer/return/exchange code and this prompt.

## Dependencies and policy

Depends on catalog, inventory custody/WAC and accounting-event foundation. Store scope is server-enforced. Entire order belongs to one fulfillment store. New order Pending. Reservation changes available overlay, never on-hand or revenue. OPEN-010 controls order numbering/expiry/release; do not invent expiry.

### Commercial snapshots

Persist gross unit selling price, quantity, line discount/line total on each immutable line. Persist order-level discount as a separate order-level amount, never allocate it to lines. Separately preserve product subtotal, line discounts, order discount, shipping, packaging, COD, other charge, paid and collectable. Example from business rules is an acceptance case. Product margin/COGS reports cannot quietly spread order discount over products.

Customer search by phone; warn potential duplicate, never auto-merge on name. Snapshot name, primary/alternative phone and address as-of order. Address includes district/area/upazila/landmark where supported. Channel launch values Facebook, Website, Offline; preserve existing historical channels.

## Work

Create/edit/list/detail, bulk order entry (each row independent and retryable), customer directory, product/variant selector grouped by base product, unique variant lines, store availability, totals, reservation transactions, transitions, all-items dispatch, partial delivery outcomes and event history. Before dispatch authorized edits recalculate reservation; after dispatch corrections are controlled, never destructive. Courier status and internal status remain separate. Return stages: expected → physical receive → inspect; returned item remains quarantine until inspected; delivered events never erased. Exchange creates separately linked replacement order/fulfillment and explicit payable/refundable difference.

Accounting source events only: deliver quantities recognize revenue/COGS under approved mappings; dispatch/reservation do not. If mapping is open, write a pending event, not invented journal. Returns/replacements reference original cost/event.

## Tests

Customer phone match/duplicate warning; multi-variant order, store isolation, reservation rollback and negative stock; separate discount persistence; line snapshots unaffected by parent discount or later catalog edits; update before vs after dispatch; event append; partial delivery/refused/customer return/courier return expected/physical receive/inspection distinctions; exchange linked fulfillment; delivered-only posting; bulk row-level outcome/idempotent retry; permissions/audit.

## Completion

Update endpoints/schema/order/accounting docs, UI, tests, changelog/status/handoff. Record OPEN-010/011/012 and accountant dependencies without making assumptions. Next: `prompts/05-settlements.md`.
