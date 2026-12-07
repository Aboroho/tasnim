# Decision register

**Rule:** `APPROVED` is owner policy. `OPEN` must not be implemented as an assumed default. A proposal is not a decision. This register was reconstructed on 2026-12-07 because the repository previously contained no `docs/decisions` register.

## Owner-approved decisions recorded on 2026-12-07

- **Order-level discounts stay distinct** from line discounts. Never allocate to product lines. See OPEN-006 status below and `docs/business/business-rules.md`.
- Double-entry accounting from initial operational release; accrual basis; July–June financial year; automatic postings only through approved event/account mappings; manual journals Admin/Accountant only.
- Store-independent stock, business-wide variant WAC across all owned custody, reservations as overlays; dispatch transfers custody; delivery recognizes sale/COGS; transfers neutral; physical returns require receipt and inspection before sellable.
- Two physical stores, BDT, launch channels Facebook/Website/Offline; Steadfast initial courier.

## Open items — do not infer approval

| ID | Status | Decision still needed | Safe interim behavior |
| --- | --- | --- | --- |
| OPEN-006 | **Partially resolved** | Order-level discount allocation is RESOLVED: keep it order-level and do not allocate. Other topics originally grouped under OPEN-006 cannot be recovered because the previous decision register is absent; do not mark them resolved. Explicitly unresolved related treatment includes tax/VAT and allocation/account mapping of shipping, packaging and other charges. Recover the original decision text before closing remaining subtopics. | Preserve all components separately; no line allocation, tax assumption or guessed ledger posting. |
| OPEN-010 | OPEN | Order identifier format/sequence; reservation expiry; release/cancellation/status timing and detailed reservation policy. | New orders Pending and reserve transactionally. Do not add expiry/auto-release or revise transitions without policy confirmation. |
| OPEN-011 | OPEN | Employee permission defaults, store scopes, assignment authority and any payroll scope. | Existing role/permission assignments remain; do not infer staff defaults or implement payroll. |
| OPEN-012 | OPEN | Customer/employee/provider-data privacy, retention durations, deletion/anonymization and export policy. | Restrict by existing permissions; minimize exposure; preserve transaction evidence pending approved retention schedule. |
| OPEN-013 | OPEN | Account-specific Hostinger limits (process count, Node runtime, memory, cron, persistent disk, MySQL limits/backups). | Design shared-hosting-compatible; verify with the actual plan before deployment. |
| OPEN-014 | OPEN | Official Steadfast API contract for payments, pagination, field semantics, stable line identity, authentication/webhook signature and retry policy. | Provider adapter only; preserve raw payload; show ambiguous lines; no automatic allocation of unverified data. |
| ACCOUNTING-001 | OPEN / accountant | Chart of accounts, account codes, posting mappings for each event, opening balances, AR/AP/COD/courier clearing, inventory/COGS, returns, adjustments, expenses, journals and period close. | Build posting engine and event ledger; leave unmapped events in explicit pending/unposted state. Never invent balancing accounts. |
| ACCOUNTING-002 | OPEN / accountant | Tax/VAT registration, inclusive/exclusive pricing, rate, invoice/tax point, tax account mappings and return treatment. | No tax calculation/posting assumptions; keep configurable and visibly unconfigured. |
| ACCOUNTING-003 | OPEN / accountant | Allocation/posting treatment of shipping, packaging, COD and miscellaneous customer charges/credits. | Store separate components; no product-line allocation; no unapproved posting. |
| INVENTORY-001 | OPEN / owner + engineering proposal | Approval threshold/category rules for high-risk adjustments and transfer discrepancy quantities; role approval and dual-control thresholds. | Enforce self-approval prohibition when designated high-risk; do not hard-code a threshold. Keep configuration disabled/pending until approved. |
| COURIER-001 | OPEN / owner + provider verification | Whether any provider dispute, partial payout, multi-parcel line, chargeback, withheld amount or refund is a distinct settlement allocation event; stable identity proof. | Preserve raw snapshots and explicit human matching/correction. |

## OPEN-006 preservation note

No prior register or source BRD is present in the checked-out repository, so the complete original OPEN-006 wording and its other subtopics cannot be byte-for-byte preserved or reconstructed. This update resolves only the exact newly approved order-discount allocation question. The unknown remainder stays open by default; recover the original record from its owner/source before changing its title, scope or disposition.

## Source-document availability

- `prompts/README.md` refers to `prompts/master-project-prompt.md`, but that file is absent from the current Git tree.
- No original BRD file or prior BRD SHA-256 record exists in the current Git tree. The owner-provided requirements in the active conversation were used as the policy source for this update; no BRD was created, rewritten or hashed as a substitute.
