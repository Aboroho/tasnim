# Business Overview

## The business

A women's shoes and bags retailer in Bangladesh operating **two stores** (one physical store in Dhaka and one
online/warehouse operation). Sales arrive through:

- Facebook page messages (manual order entry)
- The business website (orders entered or imported)
- Phone / WhatsApp
- Walk-in purchases at the physical store

Products are shoes (sizes 35–42) and bags/wallets (sizes Mini–Oversized), each in multiple colours. The same catalogue is
shared by both stores; stock is not.

## What the system must do

| Area | Business need |
| --- | --- |
| Catalog | One clean product list with reusable attributes; variants generated automatically with predictable SKUs |
| Stock | Know exactly what is available per store, what is reserved by pending orders, what is with the courier, what came back, and what is damaged |
| Cost | One business-wide weighted average cost per variant, updated by purchases and accepted returns |
| Purchases | Order from suppliers, receive partially, record damaged/rejected pieces, distribute freight and other costs into landed cost |
| Orders | Fast entry (including bulk/CSV), correct prices at the moment of sale, partial delivery by the courier, no partial dispatch |
| Returns | Goods come back through the courier or from customers; nothing is resellable until it is physically received and inspected |
| Exchanges | Replace a returned item with a new fulfilment order linked to the original |
| Courier | Book Steadfast consignments individually or in bulk; track status without letting courier statuses change stock |
| Money from courier | Reconcile **Payment IDs** against orders: collected COD, delivery charge, return charge, other deductions, net payable, settlement date |
| Oversight | Permission-aware access, full audit trail, operational reports (not accounting) |

## Explicit exclusions

- **No accounting/bookkeeping**: no journal entries, ledgers, trial balance or financial statements. Money fields are
  operational (what the courier collected/charged/paid) and feed reports only.
- **No payroll**.
- **No microservices**. A single API process and a single web process, suitable for shared hosting.

## Core operating rules

1. **Stock cannot go negative.** Available = on hand − reserved, guarded at the database update.
2. **Nothing is deleted if it has history.** Products archive; records are superseded, not erased.
3. **Courier status ≠ physical stock movement.** A "return received" status at Steadfast does not put goods back on the
   shelf; a human records the physical receipt and inspection.
4. **A settlement is applied once.** Corrections supersede allocations and are audited.
5. **SKUs are stable.** Once variants exist, the base SKU is immutable; variant SKUs are previewed before creation and never
   silently rewritten.
6. **Store scope is server-side.** The active store is part of the session; the client cannot widen access by sending an id.

## Daily rhythm supported by the UI

1. Morning: dashboard alerts (low stock, orders to dispatch, returns awaiting inspection, unsettled COD).
2. Sales: create order → reserve stock → confirm → print/enter courier booking → dispatch all items.
3. Courier updates: delivery outcomes recorded per item (delivered / refused / returned / damaged / lost).
4. Returns: physical receipt → inspection → accepted units restock at original cost; damaged units go to damaged stock.
5. Weekly: receive purchase orders (partial allowed), approve additional costs, settle courier Payment IDs, review sales and
   stock reports.
