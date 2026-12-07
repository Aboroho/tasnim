# Dashboard, reporting and navigation requirements

## Navigation areas

Overview: Dashboard. Orders: Create/List/Bulk Order Entry (returns/exchange/courier actions inside order detail). Catalog: Products; Inventory; Store Transfers; Adjustments. Purchasing: Purchase List/Add Purchase; Suppliers; Supplier Invoices; Supplier Payments. People: Customers; Employees. Payments: Courier Settlements. Accounting: Chart of Accounts, Journal/Periods and ledger views restricted by role. Insight: operational and accounting reports separated/labeled. Administration: Users, Roles, Catalog Settings, System Settings, System History.

Avoid phantom links. Permission-filter groups/items on UI, with API enforcement authoritative.

## Dashboard scope

Resolve active store on server. Authorized business-wide users may request consolidated data, with clear store scope. Candidate operational cards: order count/value today; pending/to-dispatch/dispatched/delivered; delivered vs undelivered; returns to receive/inspect; store-specific available/low stock; inventory owned-value at WAC by custody; purchases outstanding receipts; courier settlement unmatched/unsettled; accounting event pending mapping and posted balance indicators. Do not combine operational collectable with ledger balances or label estimates as final accounting.

## Reports

Operational: sales by date/store/channel/product variant; order/internal/courier outcomes; delivery vs undelivered; returns/exchanges; inventory balances/custody/movement/low stock/WAC; purchases/supplier invoices/payments; courier batch reconciliation/customer history. Financial/accounting reports must use posted balanced journals and accountant-approved mapping/period rules. Distinguish draft/pending from posted. Display order-level discount separately and never allocate it across product lines in sales or margin reports.

Server filters and pagination; date ranges in business timezone; CSV export permission and cell-escaping. Desktop dense table, mobile cards; explain formulas/data freshness; loading/empty/error states.

## Current gap

Current dashboard/reports are operational; no accounting report source exists. Sidebar is grouped but does not yet include every planned invoice/supplier payment/accounting page, and dedicated bulk-order UI is not implemented. Do not surface unfinished destinations as functional.
