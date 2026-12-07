# Architecture Overview

## Shape

```
Browser (Next.js 15, App Router)
        │  same-origin /api/v1 (reverse proxy in production)
        ▼
NestJS API  ──  Session cookie + CSRF + RBAC + store scope
        │
        ├── Prisma 6 ── MySQL 8
        ├── Local disk uploads (UPLOAD_DIR) served at /uploads
        └── Steadfast HTTP API (server-side only)
```

Two deployable processes: `apps/api` (Node) and `apps/web` (Next.js). No Docker, Redis, queue or WebSocket dependency —
the target is Hostinger Business Web Hosting.

## Request lifecycle

1. `RequestContextMiddleware` assigns a request id and captures IP/user agent for audit.
2. `ThrottlerGuard` applies global rate limits (stricter on login).
3. `SessionAuthGuard` validates the `tasnim_session` cookie (hashed token in `Session`), loads roles, permissions and
   assigned stores, rejects expired/revoked sessions, and enforces CSRF for state-changing verbs.
4. `PermissionsGuard` checks `@RequirePermissions(...)` against the resolved permission set.
5. `ValidationPipe` (whitelist, forbid unknown, transform) produces a typed 422 envelope.
6. Controller → service. Services resolve the active store via `StoreContextService` (never trust a raw `storeId`).
7. `ResponseInterceptor` wraps success payloads. `AllExceptionsFilter` maps business, validation, Prisma and unknown errors
   into `{ success: false, error }` with the request id.

## Module map (API)

| Module | Responsibility |
| --- | --- |
| `auth` | login/logout, sessions, CSRF, password change, switch store |
| `users`, `roles`, `stores`, `employees` | identity and access administration |
| `catalog` | categories, brands, attributes, products, variants, SKU preview, images |
| `inventory` | balances, movement ledger, adjustments, transfers, WAC |
| `suppliers`, `purchases` | supplier records, purchase lifecycle, receipts, landed cost |
| `customers` | shared customer directory |
| `orders` | order lifecycle, reservations, dispatch, item delivery outcomes, bulk import |
| `returns`, `exchanges` | returns with receipt + inspection, replacement fulfilment |
| `couriers`, `settlements` | Steadfast adapter, bookings, tracking, Payment-ID reconciliation |
| `reports`, `dashboard` | operational reporting and alerts |
| `accounting` | chart of accounts, July–June periods, balanced manual journals, pending accounting source events; automatic posting rules remain unimplemented |
| `audit`, `settings`, `uploads`, `health` | oversight and platform |

## Data integrity strategy

- **Conditional SQL updates** for stock: `UPDATE ... SET onHand = onHand - ? WHERE onHand >= ?`; zero affected rows →
  `INSUFFICIENT_STOCK`. Balances are created with `INSERT IGNORE` to avoid lost updates under concurrency.
- **Append-only ledgers**: `InventoryMovement`, `VariantCostLedgerEntry`, `CourierSettlementSnapshot`,
  `CourierTrackingEvent`, `DeliveryEvent`, `OrderItemDeliveryOutcome`, `AuditLog`.
- **Transactions** wrap multi-row operations (dispatch, delivery, receipt, confirmation, corrections).
- **Idempotency**: order creation keys (`IdempotencyRequest`/`Order` idempotency), courier booking per order with a unique
  invoice reference, settlement uniqueness on `(providerId, paymentId)`. Owner-approved multiple allocations per order are required; current one-active-per-order rule is a known implementation gap. Per-line identity must be based on verified provider identity, not a fallback array index.
- **Accounting**: approved requirement is double-entry accrual from initial operational release; immutable journals and source events, July–June periods, accountant-approved mappings only. A minimal schema/API foundation exists in the current branch, but automatic posting rules/processor and mapped operational posting are not implemented; no mappings may be guessed. See `docs/accounting/accounting-requirements.md`.
- **Snapshots**: order items store product name, variant SKU, unit price, unit cost and landing snapshot so later catalogue
  edits never change history.

## Cross-cutting decisions

- JSON amounts are **strings** (2dp money, 6dp costs); internal arithmetic uses BigInt-scaled helpers or `Prisma.Decimal`.
  JavaScript `number` is only used for counts and sanity checks.
- Base URL `/api/v1`; docs `/api/docs`; health at `/health`.
- Uploads are local; database stores URL + storage key. Production must place `UPLOAD_DIR` on persistent storage and serve
  it through the web proxy.
- Sessions are database-backed, so logout/revocation works without Redis.

See `docs/adr/` for the recorded trade-offs.
