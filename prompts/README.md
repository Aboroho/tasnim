# Implementation prompt library

These prompts are task contracts; current approved policy is `docs/business/business-rules.md`, not historical implementation text. Read the root continuity docs and the linked decision register before every prompt. Do not treat a prompt as proof its task is complete.

## Source and provenance

- The previous README named `prompts/master-project-prompt.md`, but it is absent from the repository tree. No original BRD or recorded original BRD SHA-256 was found in tracked files. The original has not been reconstructed or modified. See `docs/decisions/OPEN-DECISIONS.md`.
- Owner policy supplied 2026-12-07 is captured in `docs/business/business-rules.md`; prior contradictions are logged in `docs/decisions/BUSINESS-POLICY-REVIEW.md`.

## Dependency sequence

1. [`00-accounting-foundation.md`](00-accounting-foundation.md) — common immutable accrual double-entry engine and pending mapping gates (new prerequisite).
2. [`01-catalog.md`](01-catalog.md) — product/variant master data.
3. [`02-inventory.md`](02-inventory.md) — custody, WAC, movements, transfer, adjustment/approval.
4. [`03-purchasing.md`](03-purchasing.md) — PO, receipt, landed costs, invoice/AP/payment allocations.
5. [`04-orders.md`](04-orders.md) — customer, order/reservations/delivery/returns/exchanges.
6. [`05-settlements.md`](05-settlements.md) — Steadfast payment matching and settlement accounting event.
7. [`06-dashboard-reports-navigation.md`](06-dashboard-reports-navigation.md) — integrate verified domains and permissioned reports.

The six operational prompts (01–06) are self-contained and explicitly depend on prior contracts. Accounting foundation is an additional prerequisite because owner made it part of initial release.

## Required working agreement for every agent

- Work on the current Arena branch only; preserve unrelated work.
- Read `AGENTS.md`, `IMPLEMENTATION_STATUS.md`, `HANDOFF.md`, README, approved business rules, open decisions, relevant domain docs, schema and the assigned prompt.
- Do not invent unresolved policy or provider contract; mark proposals as proposals.
- Server owns money/stock validation, permissions and store scope. Decimal money, immutable movements/journals, safe transactions/idempotency.
- Don't run/provision MySQL here. Distinguish offline schema validation from real migration/runtime.
- Run available typecheck/tests/builds, update status/handoff/docs/changelog, list exact verification and next prompt. No unsupported pass claims.
