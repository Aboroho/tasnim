# Purchasing and supplier liabilities

## Stages are distinct

1. Supplier and purchase order.
2. Physical receipt(s), actual quantity and cost.
3. Additional landed cost, classification/allocation and approval.
4. Supplier invoice(s) matched to one/more partial receipts.
5. Supplier payment(s) allocated to invoice(s).

A PO is a commitment only: no inventory, payable or journal. Receipt increases owned inventory and WAC only for actually received quantity. Partial/multiple receipt history is immutable. Over-receipt requires explicit authorized policy; no silent excess.

## Supplier and PO fields

Supplier identity/contact/active state/history. PO supplier, destination physical store, date, expected date, supplier reference, notes and variant ordered quantities. Expected unit costs are optional estimates, never actual receipt cost. Duplicate variant rows are prevented unless a documented separate-line purpose exists.

## Receipt

Receipt reference/date/store/receiver, variant received quantity, actual unit cost, damaged/rejected quantities and discrepancy notes. Outstanding=ordered quantity−cumulative accepted/received under the approved quantity semantics. Use locked transactional updates and a ledger movement for actual owned stock. Preserve invoice and receipt linkage.

## Landed cost

Keep additional cost record separate (type, amount, date/reference, direct/shared, inventory-vs-expense, approval, allocation basis and per-line values). Direct costs are line-specific. Shared costs default to extended purchase value; quantity/equal/other basis only if explicitly selected and justified. Deterministic DECIMAL residual allocation. Only approved inventory-attributable cost updates WAC. Tax/account mapping requires accountant.

## Invoices and supplier payments

Invoice number/date/supplier/currency/total and invoice lines matched to one or more receipts; show matched/unmatched/variance, duplicate detection and audited correction. PO alone never creates AP. Supplier payment includes date/method/ref/amount and explicit multi-invoice allocations; preserve unapplied credit and corrections. This schema/workflow is missing in current code and must be added without conflating courier settlement.

## Accounting dependency

Journal posting for receipt, invoice and payment depends on accountant-approved inventory/AP/GRNI/tax/cash mappings. Persist retryable source events; no guessed balancing accounts. See `docs/accounting/accounting-requirements.md`.
