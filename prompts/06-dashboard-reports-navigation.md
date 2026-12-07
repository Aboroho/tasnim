# Implementation prompt 06 — Dashboard, reports and navigation integration

Read project continuity, business rules, OPEN-DECISIONS, policy review, architecture, accounting requirements and relevant catalog/inventory/purchasing/order/settlement docs, API routes/services and this prompt. Verify endpoint scope and permission rules before building UI.

## Dependencies

Integrate completed/verified catalog, inventory, purchasing, orders, accounting and settlements. If a dependency is incomplete, show a truthful unavailable/pending state rather than inventing totals. No client-authoritative money/stock arithmetic.

## Work

Permission-aware navigation: Dashboard; Orders; Catalog; Inventory; Purchasing; Customers; Employees; Courier settlements; Supplier payments; Accounting; Reports; Administration. Returns/exchanges remain within order details. Distinguish supplier payments, courier settlements, customer payments and cash/bank.

Dashboard uses active store for store-scoped users, authorized all-store totals only for business-wide users. Show order pipeline, low stock, stock custody, purchases awaiting receipt, unsettled courier allocations, accounting pending mappings and latest events where source data supports it. Visibly label operational vs posted-ledger metrics.

Reports: operational sales by date/store/channel/product; delivered vs undelivered; separate line and order discounts; stock valuation WAC across all owned custody, movement and low stock; purchase/receipt/supplier balances; returns/exchanges; settlement reconciliation; accounting trial-balance/ledger/reporting only when accountant mapping/period data is configured. Never allocate order-level discount to product lines for margin.

Provide server-side filters/date ranges/pagination and CSV export with permission checks; avoid decorative charts. Desktop tables; mobile cards; skeleton/loading/empty/error states and keyboard access.

## Tests

Permission/store-scoped aggregation, date boundaries July–June, statuses, delivered vs undelivered, no duplicate custody, separate order-level discount in every report, pending vs posted journals, export authorization/escaping and mobile navigation. Add UI tests if an existing suitable framework is present.

## Completion

Update nav/report/API/docs, changelog, status, handoff and prompt index. State source queries and formulas exactly; no accounting projections without approved mapping. Next: run end-to-end integration/browser verification; keep MySQL/Hostinger/Steadfast assumptions explicit.
