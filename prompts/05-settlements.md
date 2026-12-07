# Implementation prompt 05 — Courier settlements and reconciliation

Read project continuity docs, approved rules, OPEN-014, policy review, `docs/modules/settlements.md`, accounting requirements, `docs/integrations/steadfast.md`, official provider docs available in the repo, settlement/courier schema/services/UI/tests, then this prompt.

## Dependencies and guardrails

Depends on order/courier event model and accounting foundation. Preserve raw immutable provider snapshots; normalized batches/lines and allocations are separate; multiple Payment IDs/allocations per order are allowed. Settlement does not imply delivery. Customer payments, courier collections, courier batch remittance, supplier payments and cash/bank transactions are separate domains.

OPEN-014 remains open until stable provider identity, endpoint/auth, pagination and field meanings are verified from official documentation/real authorized test. Never infer `charges` semantics, match via order amount, use unstable array index as persistent identity, or auto-apply ambiguous/unmatched lines. Preserve each confirmed allocation and correction; refetch idempotently. Account posting remains pending where mapping isn't approved.

## Work

Provider adapter; payment list/page sync; manual Payment ID fetch; validation/normalization; snapshot version/checksum; duplicate/conflict detection; stable-line identity after proof; exact/invoice/tracking matching as documented; reviewer-controlled order allocation; multiple settlements/order; corrections/reversals; order derived settlement summary from allocation history; responsive payment list with expandable lines, raw snapshot access by permission, unmatched queue and reconciled totals.

## Tests

Provider fixtures separate from live tests; malformed/missing fields; pagination; idempotency; unchanged/changed confirmed payload; duplicate/ambiguous/multiple order/multiple payment cases; allocation transaction rollback; correction history; totals without double count; independent internal/courier/settlement statuses; accounting event pending/approved; permissions and raw-data access. Do not report a mocked test as live provider verification.

## Completion

Update provider/API/accounting docs, schema/migrations, tests, changelog/status/handoff. List exact unverified provider assumptions. Next: `prompts/06-dashboard-reports-navigation.md`.
