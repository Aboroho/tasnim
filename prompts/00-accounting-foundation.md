# Implementation prompt 00 — Accounting foundation (dependency prerequisite)

You are implementing the accounting foundation for Tasnim. Read `AGENTS.md`, `IMPLEMENTATION_STATUS.md`, `HANDOFF.md`, `README.md`, `docs/business/business-rules.md`, `docs/decisions/OPEN-DECISIONS.md`, `docs/decisions/BUSINESS-POLICY-REVIEW.md`, `docs/accounting/accounting-requirements.md`, `docs/architecture/overview.md`, `docs/database/schema.md`, relevant ADRs and this prompt before coding. Verify these documents against current Prisma/Nest/Next code.

## Authority and constraints

- Owner-approved: double-entry accrual accounting from the initial operational release; BDT; July–June financial year; automatic postings for approved business events; manual journals only for authorized Admin/Accountant users.
- Never invent chart-of-account codes, account mappings, tax/VAT, shipping/packaging allocation, opening balances, GRNI/AP policy, round-off account, close/reopen, or missing posting treatment. Keep unmapped events in an explicit safe pending state.
- Preserve current uncommitted work and historical records. Do not require Docker, Redis, a worker, root access or VPS-only services. MySQL is not available in this environment; offline schema validation is not database deployment.

## Scope

Design and implement the common immutable journal/event foundation, BDT DECIMAL precision and validation, July–June period logic, server permissions, idempotent source-event posting, configurable accountant-approved posting rules, manual balanced-journal workflow and correction/reversal trail. Do not guess domain-specific mappings. Domain prompts 02–04/settlements must integrate via event contracts, not duplicate posting logic.

## Acceptance criteria

- Posted journal lines balance to 0.00 after deterministic rounding; no JS float authority.
- Source event is idempotent; failed mapping is visible and safely retryable, never a fabricated journal.
- Posted entries are append-only; correction is linked reversal/adjustment with actor/reason/audit.
- Fiscal year boundary is July 1–June 30; only approved open periods accept posting.
- Manual journal endpoints enforce Admin/Accountant permission server-side.
- Unapproved account mapping/tax/period-close decisions remain OPEN and documented.
- Existing operations can commit an `AccountingEvent`/outbox in the same DB transaction. Scheduled polling can run via a compatible cron; do not mandate an always-running worker.

## Tests

Balanced/unbalanced lines, decimal edge/rounding, fiscal year boundaries, valid/closed period, duplicate source event, pending map, retry, immutable post, reversal chain, permission denial, audit. Add runtime/MySQL concurrency tests only where environment permits and state limitations honestly.

## Delivery

Update schema docs/migration SQL safely, API docs, accounting requirements, permissions docs, tests, changelog, status and handoff. Report exact account mappings still awaiting an accountant and identify the next prompt: `prompts/01-catalog.md` then `prompts/02-inventory.md`.
