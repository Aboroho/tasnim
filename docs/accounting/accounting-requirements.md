# Accounting requirements and implementation boundary

**Policy status:** double-entry accrual accounting is owner-approved for initial operational release (2026-12-07). Specific account mappings, tax treatment, shipping/packaging allocation and opening balances are not approved. The schema/service foundation and gated posting-rule/event-processing endpoints now exist, but there are no seeded accounts or mappings and MySQL migration/runtime verification is outstanding.

## Calendar, currency and precision

- Base currency BDT; fiscal year starts July 1 and ends June 30.
- Store transactional values as MySQL DECIMAL / Prisma Decimal. Post/present BDT transactions at 2 decimal places; retain unit-WAC/intermediate precision at 6 decimals (current project schema is 20,6).
- Round journal lines by a documented deterministic policy before enforcing total debits = total credits. Any rounding residual must go to a specifically approved rounding account, never an invented account.

## Core records/services required

Implemented schema entities and remaining requirements:

- `Account`: stable code/name/type and active state are implemented. Allowed normal-side and control-account markers are not yet modeled.
- `AccountingPeriod`: date bounds, July–June annual creation, open/closed state and close actor/time are implemented.
- `JournalEntry`: date, unique reference, source-event identity, status, description, BDT currency, actor, reversal link and posting timestamp are implemented.
- `JournalLine`: account, DECIMAL debit/credit, optional store, memo and source identity are implemented. Customer/supplier/order/product/variant dimensions remain unmodeled pending approved requirements; exactly one positive debit or credit is enforced by service validation.
- `AccountingEvent`: source domain, unique event key, payload, processing state, attempt/error/timestamps are implemented. Payload version/checksum are not currently modeled.
- `PostingRule`/`PostingRuleLine`: event type, version, effective date window, account/amount-field/debit-credit mapping, draft/active state and approval actor/time are implemented. Account mappings stay inactive until explicitly configured and activated under accountant permissions.
- Manual journal endpoints/actions gated by `accounting.journal.create`, `accounting.journal.post`, `accounting.period.close` or equivalent; Admin/Accountant only. Permission catalog changes require an explicit review of role templates.

These records should be append-only after posting. Corrections use a reversal/correction entry linked to the original; never edit or delete a posted entry. Period close must reject ordinary back-dated posts; an authorized reopening process is not yet defined and remains open for accountant review.

## Posting event boundaries

Automatic journal requirements attach to committed business events, not UI/API clicks. Each journal must be created in the same transaction as the domain event when feasible; if not, persist a retry-safe AccountingEvent/outbox row in the same transaction and process via deployment-compatible cron/database polling. No always-on worker required.

| Business event | Timing fixed by owner | Mapping status |
| --- | --- | --- |
| Purchase order created/confirmed | No asset/payable posting | Explicitly no posting |
| Physical purchase receipt | Inventory owned quantity/cost changes | Inventory/receipt offset mapping requires accountant approval; supplier payable not created merely by PO/receipt absent invoice policy |
| Supplier invoice matched to receipts | Invoice/AP event is distinct | AP, inventory accrual/GRNI, taxes and mismatch treatment require accountant approval |
| Supplier payment allocation | Reduces supplier payable/increases cash/bank | Accounts and payment method treatment require accountant approval |
| Order created/reserved | No completed sale/COGS | No sale/COGS entry at reservation |
| Courier booking/dispatch | Custody state changes; not sale | No revenue/COGS at dispatch; stock remains owned through courier custody |
| Confirmed delivery | Recognize delivered product consideration and COGS for delivered quantities under accrual accounting | Revenue, discounts, receivable/COD clearing, sales tax, COGS/inventory account mappings require accountant approval |
| Order-level discount | Separate order-level economic component, no product-line allocation | Must remain independently traceable in posting/reporting; exact contra-revenue/account mapping requires accountant approval |
| Physical customer/courier return | Original dispatch cost and linked reversal evidence retained; returned goods enter quarantine. A pending `RETURN_PHYSICALLY_RECEIVED` event records physical receipt and the available item cost snapshot. | Revenue/receivable/COGS/inventory reversal mapping and amounts require accountant approval; no posting on courier status alone |
| Return inspection | Sellable/damaged custody outcome | Reclassification/write-down mapping requires accountant approval; accepted stock retains original dispatch cost evidence |
| Store transfer | Source/destination custody moves; WAC-neutral and financially neutral | No revenue, purchase, expense, profit or business-wide WAC entry. Any optional location-only inventory accounting is not approved and must not alter total value. |
| Stock adjustment/write-off | Explicit authorized movement | Expense/loss/inventory mapping and thresholds require accountant/owner approval |
| Courier settlement confirmation | Courier remittance/reconciliation separate from delivery | Courier receivable, cash/bank and verified fee/deduction accounts require accountant approval. Unmatched/ambiguous lines remain unposted. |
| Exchange replacement | New linked fulfillment; preserve original order | Separate revenue/COGS and any price-difference receipt/refund mapping require accountant approval |

A missing mapping leaves a visible `PENDING_MAPPING` event and must not block an otherwise approved operational inventory event unless atomicity requirements or risk assessment require safe suspension. Do not create a fake balancing suspense account without approval.

## Order consideration presentation

Persist and report separately: gross line value, each line discount, product subtotal after line discounts, order-level discount, shipping, packaging, COD, other charges, paid amount, collectable amount. Order-level discount is not allocated to product lines. The GL journal may summarize the order-level component to an approved order-level account/dimension, but may not silently change the line snapshots or product margin basis.

## Manual journals and security

- Only authorized Admin/Accountant roles may create/post manual journals; dual approval/second-person controls are not specified unless accountant/owner approves them.
- Require journal date, description, source/reference or reason, balanced lines, valid open period, actor and audit snapshot.
- Separate create vs post permissions if approved role matrix supports it. No direct SQL/Prisma writes from UI components.
- Protect provider raw data and customer/supplier data under OPEN-012. Do not include secrets or credentials in journal metadata/audit.

## Reporting boundary

Accounting reports derive from posted journal lines and clearly distinguish draft/unposted events. Operational dashboards must not label operational totals as ledger balances. Financial statements/management reports are a future requirements decision; the current approved requirement is an accounting engine, not permission to invent presentation, tax, or statutory filing formats.

## Acceptance tests

- Journal balances after rounding; unbalanced journal is rejected.
- Posting idempotency by source event; duplicate event cannot post twice.
- Pending mapping is visible and no guessed account is used.
- Period-date validation and July–June fiscal boundary.
- Posted entries cannot be mutated/deleted; reversal retains linkage and audit.
- Manual journal server permission enforced; unauthorized roles denied.
- Delivered quantity—not reserved/dispatched/undelivered quantity—drives approved sale/COGS events.
- Order-level discount stays separate from each line through API, storage, journal source data and reports.
- Store transfer does not change total business WAC/owned quantity or financial totals.
- Settlement refetch/correction creates immutable snapshots and auditable allocation/journal correction behavior.
