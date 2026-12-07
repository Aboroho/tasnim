# Accounting

See [`accounting-requirements.md`](accounting-requirements.md) for the approved double-entry accrual scope, immutable posting model, event boundaries, approval gates, tests and still-open mappings.

**Implementation status:** a minimal schema/API foundation exists in this branch: accounts, annual July–June periods, balanced manual journal draft/post, close guard, and idempotent pending source events (order delivery, purchase receipt, settlement confirmation/correction). Additive SQL is not MySQL-applied. Automatic approved posting-rule configuration/processing, reversals, and accountant-facing UI are not yet implemented. Events remain pending; no operational data is posted with guessed mappings.
