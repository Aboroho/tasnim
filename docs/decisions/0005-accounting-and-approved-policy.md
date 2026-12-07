# ADR 0005 — Accrual accounting and owner-approved operating policies

- **Status:** Accepted as policy; implementation incomplete and account mappings gated
- **Date:** 2026-12-07
- **Source:** Owner-approved task in conversation; original BRD not present in current repository tree

## Context

Historic ADR/business prose explicitly excluded accounting and also chose dispatch-time WAC reduction plus one active settlement allocation per order. Owner has now approved double-entry accounting from initial release, accrual basis, July–June fiscal year, delivery-time completed sales/COGS, business-wide WAC across all owned custody, separate order-level discounts and multi-payment settlement allocation.

## Decision

1. Use event-sourced/idempotent accounting source events and immutable balanced journals. Manual journal creation/posting is limited to authorized Admin/Accountant users. Periods follow July 1–June 30.
2. Only accountant-approved accounts and event mappings may post. Unknown tax, account, opening-balance, charge-allocation and closing-period treatment stays pending/unposted, not guessed.
3. Reserved stock is an overlay. Dispatch changes custody only. Confirmed delivery recognizes completed sale/COGS for delivered quantities. Transfers are financially neutral. WAC includes owned store, transit, courier, quarantine and damaged custody until an authorized ownership/write-off event.
4. Order-level discount persists independently from line discounts; no line allocation.
5. An order may have allocations in multiple settlement Payment IDs; retain each immutable allocation and derive order summary from history.
6. Existing generated schema/runtime limitations do not imply a deployed migration. Use explicit additive migrations and reconciliation plans for historical data.

## Consequences

- Old “no accounting” instructions and older ADR language are superseded for future work.
- Current code/schema are noncompliant in documented areas; see policy review. Historical `discountTotal` cannot be split without source evidence, and WAC history cannot be bulk-rewritten without reconciliation.
- This ADR does not resolve OPEN-010..014 or accountant-dependent mappings/tax decisions. It does not authorize statutory filing formats, payroll or additional financial policy.
