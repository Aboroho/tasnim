# API Reference

> This endpoint list describes the current code baseline, not full compliance with owner-approved policy dated 2026-12-07. Separate order discounts, delivery-time WAC changes, multi-Settlement-IDs-per-order allocation logic, and a minimal accounting foundation (accounts, annual periods, balanced manual draft/post, pending event capture) are implemented in the current branch, but additive migrations are not MySQL-applied. Automatic posting-rule configuration/processing, supplier invoice/payment APIs and several other workflows remain incomplete. See `docs/decisions/BUSINESS-POLICY-REVIEW.md` before relying on domain completeness.

Base URL: `/api/v1` (production: `https://<domain>/api/v1`). Interactive docs: `/api/docs` (Swagger, cookie auth).

## Envelope

Success:

```json
{ "success": true, "data": { ... }, "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 }, "requestId": "..." }
```

Error:

```json
{ "success": false, "error": { "code": "INSUFFICIENT_STOCK", "message": "...", "details": [], "requestId": "..." } }
```

Validation failures are `422 VALIDATION_ERROR` with `details[{ field, messages[] }]`. Business conflicts are usually `409`;
unauthenticated requests `401`; permission failures `403`; missing resources `404`.

## Authentication

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/auth/login` | `{ email, password, storeId? }` sets `tasnim_session` (HttpOnly) + readable `tasnim_csrf`; rate-limited |
| POST | `/auth/logout` | Requires session + CSRF |
| GET | `/auth/me` | Returns user, permissions, stores, active store |
| POST | `/auth/switch-store` | `{ storeId }`; must be assigned |
| POST | `/auth/change-password` | Old + new password |

State-changing requests must send `X-CSRF-Token` equal to the `tasnim_csrf` cookie. Store-scoped requests may send
`X-Store-Id`; it must equal the session's active store or the call is rejected.

## Domain endpoints (summary)

| Domain | Representative paths |
| --- | --- |
| Catalog | `GET/POST /products`, `GET /products/:id`, `POST /products/sku-preview`, `PATCH /products/:id`, `POST /products/:id/archive`, `POST /products/:id/variants`, `GET /variants/search` (catalog search including zero stock), `GET/POST /categories`, `/brands`, `/attributes` |
| Inventory | `GET /inventory`, `GET /inventory/movements`, `POST /stock-adjustments`, `GET/POST /transfers`, `POST /transfers/:id/dispatch`, `POST /transfers/:id/receive` |
| Suppliers | `GET/POST /suppliers`, `PATCH /suppliers/:id`, `GET /suppliers/:id/purchases` |
| Purchases | `GET/POST /purchases`, `PATCH /purchases/:id`, `POST /purchases/:id/confirm`, `POST /purchases/:id/receive`, `POST /purchases/:id/complete`, `POST /purchases/:id/cancel`, `POST /purchases/:id/costs`, `POST /purchases/:id/costs/:costId/approve`, `GET /purchase-receipts` |
| Orders | `GET/POST /orders`, `GET /orders/meta`, `POST /orders/bulk`, `PATCH /orders/:id`, `POST /orders/:id/status`, `POST /orders/:id/cancel`, `POST /orders/:id/dispatch`, `POST /orders/:id/delivery-outcomes`, `POST /orders/:id/notes`, `GET /orders/:id/settlement` |
| Returns | `GET/POST /returns`, `POST /returns/:id/expect`, `POST /returns/:id/receive`, `POST /returns/:id/inspect`, `POST /returns/:id/cancel` |
| Exchanges | `GET/POST /exchanges`, `POST /exchanges/:id/sync-status`, `POST /exchanges/:id/cancel` |
| Couriers | `GET /couriers/providers`, `POST /couriers/orders/:orderId/book`, `POST /couriers/bookings/bulk`, `POST /couriers/bookings/:id/sync`, `GET /couriers/bookings`, `GET /couriers/ping` |
| Settlements | `GET /settlements`, `POST /settlements/fetch` (`{ paymentId }`), `POST /settlements/:id/confirm`, `POST /settlements/:id/corrections`, `POST /settlements/lines/:lineId/remove`, `GET /settlements/:id/orders`, `GET /settlements/payments` |
| Reports | `GET /reports/sales|products|inventory-valuation|purchases|returns|settlements|customers|stock-movements` |
| Dashboard | `GET /dashboard/summary`, `GET /dashboard/badges` |
| Accounting | `GET/POST /accounting/accounts`, `GET /accounting/periods`, `POST /accounting/periods/fiscal-year`, `POST /accounting/periods/:id/close`, `GET /accounting/journals`, `POST /accounting/journals/manual`, `POST /accounting/journals/:id/post|reverse`, `GET/POST /accounting/posting-rules`, `POST /accounting/posting-rules/:id/activate`, `GET /accounting/events/pending`, `POST /accounting/events/:id/process` |
| Admin | `/users`, `/roles`, `/stores`, `/employees`, `/settings`, `/audit-logs`, `/uploads` |

## Pagination & filtering

Every list accepts `page` (default 1), `pageSize` (default 20, max 200), `search`, `sortBy`, `sortDir`. Domain-specific
filters are documented in Swagger (`status`, `orderId`, `from`, `to`, `movementType`, …).

## Money and quantities

Amounts are JSON strings with 2 decimals ("1890.00"); unit costs may carry 6 decimals internally. Quantities are integers.
Never send floats for money.

## Permissions used by endpoints

`product.view|manage|archive`, `inventory.view|adjust|transfer|transfer.discrepancy`, `purchase.view|manage|receive`,
`order.view|create|edit|cancel|status|dispatch|delivery`, `courier.view|book|track`, `settlement.view|fetch|confirm|correct`,
`return.view|manage|inspect`, `exchange.view|manage`, `customer.view|manage`, `report.view|export`, `employee.view|manage`,
`user.view|manage`, `role.manage`, `store.switch`, `settings.view|manage`, `audit.view`.

## Examples

Create an order (fetch channels and defaults from `GET /api/v1/orders/meta`):

```http
POST /api/v1/orders
X-CSRF-Token: <cookie value>
Content-Type: application/json

{
  "customerName": "Ayesha Rahman",
  "customerPhone": "01712345678",
  "customerAddress": "House 12, Road 5, Dhanmondi, Dhaka",
  "channelId": "<uuid from GET /orders/meta>",
  "items": [{ "variantId": "<uuid>", "quantity": 1 }],
  "shippingCharge": "80",
  "paymentMethod": "COD",
  "idempotencyKey": "fb-conv-88213"
}
```

Fetch a settlement:

```http
POST /api/v1/settlements/fetch
{ "paymentId": "SFC-88213" }
```

Response contains `changed`, `snapshotVersion` and the settlement with `lines[]` (`matchStatus`, order link, amounts),
`snapshots[]` and `corrections[]`.
