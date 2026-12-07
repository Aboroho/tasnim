# Business overview

This is a short orientation. Binding approved rules are in [`business-rules.md`](business-rules.md); unresolved matters are in [`../decisions/OPEN-DECISIONS.md`](../decisions/OPEN-DECISIONS.md). If an older statement here conflicts with those records, the dated approved rules take precedence.

## Business

A women's shoes and bags retailer in Bangladesh. Base currency is BDT. Launch sales channels are Facebook, Website and Offline. The business operates two physical stores with independent stock. Product catalog, customers and variant weighted-average cost are business-wide. Existing configured channel/store records and historical data remain valid unless an explicit migration is approved.

## System purpose

| Area | Business need |
| --- | --- |
| Catalog | Shared products and attributes; variants are SKU, purchasing and stock units |
| Stock | Independent per-store availability plus explicit custody states: store, courier, transfer transit, return quarantine and damaged |
| Cost | Business-wide per-variant WAC across business-owned custody; custody moves do not change ownership/value |
| Purchasing | Purchase orders, actual partial receipts, landed costs, separate supplier invoices and payment allocations |
| Orders | Fast entry; single-store fulfillment; line-level and order-level price snapshots; partial delivery, but no partial dispatch |
| Returns | Courier/customer return distinctions; no sellable stock until physical receipt and inspection |
| Exchanges | New linked replacement fulfillment while retaining original sale history |
| Courier settlement | Multiple Payment IDs and explicit allocations per order; immutable snapshots/corrections, independent of delivery |
| Accounting | Double-entry accrual accounting from initial operational release, with July–June fiscal year; accountant-approved mappings only |
| Oversight | Permission-aware access, audited actions and separate operational vs posted-ledger reports |

## Core rules at a glance

1. Available per store+variant is `onHand - reserved`; reservation is an overlay and no store balances are pooled for an order.
2. Stock changes are transactional and append-only. Never negative available stock or delete referenced history.
3. Dispatch transfers custody to courier; confirmed delivery, not dispatch/status, is completed sale/COGS timing.
4. Courier status is not physical receipt. Physical receipt enters return quarantine; inspection controls sellability.
5. Transfers are financially neutral and leave business-wide WAC unchanged.
6. Order-level discount stays distinct and is never allocated to product lines.
7. Accounting journals are balanced and immutable after posting. Unmapped events stay pending; no guessed account or tax policy.
8. Server resolves store scope and permissions.

## Not authorized / still open

Payroll is not approved. Do not infer reservation expiry/order numbering/status, employee defaults, privacy retention, host-specific limits, Steadfast field meanings/line identity, chart-of-account mappings, tax/VAT, opening balances or customer charge allocation. See the decision register.

## Related specifications

- [Domain module specs](../modules/README.md)
- [Accounting requirements](../accounting/accounting-requirements.md)
- [Policy reconciliation review](../decisions/BUSINESS-POLICY-REVIEW.md)
- [Ordered implementation plan](../implementation-plan-operational.md)
