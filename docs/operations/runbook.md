# Operations Runbook

## Daily

| Task | Where | Notes |
| --- | --- | --- |
| Check alerts | Dashboard | Low/out of stock, orders to dispatch, returns awaiting inspection, unsettled COD |
| Dispatch confirmed orders | Orders → Dispatch | All items dispatch together; booking is a separate step |
| Book couriers | Orders/Couriers | Single or bulk; failed bookings can be retried explicitly |
| Record delivery outcomes | Order → Delivery outcomes | Delivered / refused / returned / damaged / lost per item |
| Receive returns physically | Returns → Receive | Then inspect; only accepted units become sellable |
| Receive purchases | Purchases → Receive | Partial allowed; damaged/rejected recorded separately |

## Settlement routine (weekly or per payout)

1. Read the Payment ID from Steadfast's payout notice.
2. Settlements → **Fetch Payment ID**. Review the snapshot version and each line.
3. Resolve unmatched lines:
   - confirm the invoice corresponds to an order;
   - use **Corrections** to attach the order and amounts, with a reason.
4. Confirm when every line is matched (or explicitly allow unmatched and clean up afterwards).
5. Verify a sample of orders shows the settlement columns populated.
6. Export/download the provider statement for the owner's records. Accounting entries are an approved requirement, but current implementation has no posting module; until accountant-approved mappings are configured, settlement events must remain pending/unposted. Do not create journals with guessed accounts.

## Month-end

- Sales report (gross, discounts, delivered revenue, by channel), product performance, returns by reason.
- Inventory valuation at WAC; investigate negative/damaged anomalies.
- Purchases report: received quantities, damaged/rejected, additional costs.
- Settlement report: totals by batch, unmatched/conflict counts.
- Until the accounting module and accountant-approved mappings are implemented, export operational CSVs only and do not treat them as financial statements. Once implemented, use posted-journal reports separately from operational reports.

## Post-deploy smoke test

Run after migrations/seed and whenever the API or database is upgraded:

```bash
API_BASE=http://127.0.0.1:4000 \
SEED_ADMIN_EMAIL=admin@tasnim.local \
SEED_ADMIN_PASSWORD='ChangeMe123!' \
pnpm smoke
```

The script only logs in and reads: health, auth/me, catalog, inventory, purchasing, orders (including `/orders/meta`),
returns, exchanges, couriers (providers/bookings/ping), settlements, customers, reports, dashboard, settings, roles,
users, audit and variant search. It fails loudly if an endpoint is missing, the envelope changes or login/CSRF breaks.
CI (`.github/workflows/ci.yml`) runs the same script against MySQL 8.4 after `prisma migrate deploy` and seeding.

### End-to-end business flow

After the smoke test passes, exercise the write path on a non-production database:

```bash
pnpm test:e2e
```

It creates its own category attribute, product/variant, supplier, purchase (two receipts with an approved freight cost),
order (including an idempotent replay), delivery outcome, return/inspection, exchange and inter-store transfer, asserting
the stock invariants along the way. Every record is suffixed per run, so it can be repeated; it does **not** call a real
courier or create settlements. Do not point it at production.

## Common failures

| Symptom | Likely cause | Action |
| --- | --- | --- |
| `STORE_REQUIRED` | Session has no active store | Switch store or re-login |
| `STORE_FORBIDDEN` / `STORE_MISMATCH` | Stale tab or unassigned store | Refresh; verify assignment |
| `INSUFFICIENT_STOCK` | Concurrent reservation or wrong store | Check balances; adjust only with a reason |
| `COURIER_NOT_CONFIGURED` | Missing Steadfast keys | Set env vars and restart |
| `COURIER_TIMEOUT` | Provider slow; booking may exist | Do not re-book blindly; check the provider portal, then `sync` |
| `ORDER_ALREADY_SETTLED` | Order already allocated in another payment | Use correction workflow, never duplicate |
| `SETTLEMENT_LOCKED` | Re-fetch of a confirmed settlement with changed data | Use corrections |
| `INVALID_RETURN_STATE` | Receive/inspect out of order | Follow REQUESTED → RECEIVED → INSPECTED |

## Backups & restore

- `mysqldump --single-transaction --routines --triggers` nightly; keep 30 daily + 12 monthly.
- Back up `UPLOAD_DIR` with the same schedule.
- Quarterly restore drill into a staging database, run the app against it, and verify a few orders/settlements.

## Security incidents

1. Revoke sessions (delete `Session` rows for the user / all users) and rotate the affected password.
2. Rotate Steadfast keys if courier credentials may be exposed.
3. Review `AuditLog` filtered by user/time/entity.
4. Preserve logs and database backups before remediation.

## Maintenance windows

- Apply migrations with `prisma migrate deploy` after a verified backup.
- Deploy API and web together when API contracts change; the web client is versioned with the API in this monorepo.
- Never edit settlement/stock rows manually in SQL. If unavoidable, record a written incident note and a corrective
  adjustment/movement so the ledger remains explainable.
