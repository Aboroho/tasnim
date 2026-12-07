# Frontend Plan

Next.js 15 App Router, React 19, Tailwind 3.4, Radix primitives with shadcn-style wrappers, TanStack Query, React Hook
Form + shared Zod schemas.

> The application has been implemented and is undergoing workflow-level refinement. See `IMPLEMENTATION_STATUS.md` for
> commands actually run and `docs/implementation-plan-redesign.md` for this redesign pass.

## Information architecture

```
/login
/(app)
  Overview: /dashboard
  Orders: /orders/new · /orders · /orders/[id] (return, exchange, courier actions)
  Catalog: /products · /inventory (balances, movements, adjustments, transfers)
  Purchasing: /purchases · /suppliers
  People: /customers
  Payments: /settlements (provider sync, Payment ID, review, confirm, corrections)
  Insight: /reports
  Administration: /accounting · /settings · /roles · /audit · /catalog setup

Legacy /returns, /exchanges and /couriers routes remain operationally available but are intentionally excluded from the
primary navigation; these functions belong to order details and delivery operations.

Navigation is filtered by permissions returned from `/auth/me`; the API remains the enforcement point.

## Accounting workspace

The permission-aware `/accounting` route provides a review surface for chart-of-account rows, July–June periods, posting rules, pending/failed events, and recent journals. Authorized users can create a fiscal year, process an event, post a draft, or create a reversal draft. Account/rule/manual-journal configuration forms and ledger reports remain API-only/not implemented in this screen; unmapped events stay explicitly pending.

## Application shell

- Mobile-first: bottom tab bar (Dashboard, Orders, Products, More) under 768px; persistent sidebar on desktop.
- Store switcher in the header when the user has more than one store; switching calls `/auth/switch-store` and invalidates
  all queries (never filters only on the client).
- Global search palette (orders, products, customers) using server search endpoints.
- Alerts from `/dashboard/summary` link directly to filtered lists.
- Toasts for mutations; inline field errors from the API's `details[{field, messages}]`.

## API client

- All calls go to the **relative** `/api/v1` path; Next.js rewrites proxy to the API in development and production.
- `credentials: 'include'`; read `tasnim_csrf` cookie and send `X-CSRF-Token` on POST/PATCH/PUT/DELETE.
- Send `X-Store-Id` from the session's active store to detect stale tabs.
- Unwrap `{ success, data, meta }`; map errors to a typed `ApiError`; redirect to `/login` on 401.
- Server components fetch via the same client using the incoming cookie; client mutations use TanStack Query with
  optimistic invalidation of affected lists and the dashboard.

## Key UX requirements

### Product and inventory hierarchy

- Product and inventory screens display base products at the top level. Each base row expands inline to show its variants; child rows never appear as independent top-level products.
- Inventory totals are server-computed from variants in the active store before product pagination; inactive variants remain visible when their stock matters. Variant adjustments continue through the inventory ledger.
- Expanded panels use the shared reveal motion, with reduced-motion preference respected. Mobile uses stacked parent cards and variant cards rather than squeezing the desktop table.

### Full-screen product picker

On phones, choosing products for an order opens a full-screen e-commerce experience: large images, attribute chips, price,
available stock per store, search and category filters, quantity stepper, sticky cart summary. Desktop uses a two-pane
variant. The picker never shows a product without an active store balance.

### Order entry

- Customer: search by phone (auto-fill existing), create inline; validate BD phone with the shared schema.
- Launch channel select (Facebook/Website/Offline); preserve existing historical/configured channels.
- Live server-matched totals: line gross less line discounts gives product subtotal; order-level discount is a separate amount and is never allocated; payable = product subtotal − order discount + shipping + packaging + other approved charges. COD/paid are separately shown.
- Idempotency key generated per form session to make retries safe.
- Save draft → confirm; edit disabled after dispatch.
- Bulk/CSV: paste or upload, preview rows, submit `POST /orders/bulk`, show per-row success/failure and allow retrying only
  failed rows.

### Inventory

- Balance table with on hand / reserved / available / in transit / with courier / awaiting inspection / damaged.
- Low-stock and out-of-stock badges; filter by store, category, status.
- Adjustment dialog requires a reason and writes through `stock-adjustments`.
- Transfers: draft cart from one store, dispatch, then receive with discrepancy highlighting; short receipt requires the
  `inventory.transfer.discrepancy` permission.

### Purchases

- Line editor with ordered qty, unit cost, line total; additional costs with allocation method.
- Receive dialog: per line received / damaged / rejected, live landed cost preview; partial receipts supported.
- Cost approval is explicit and locks after receiving starts.

### Returns & exchanges

- Return detail shows expected vs received vs inspected by line.
- Receive and inspect are separate steps with clear copy: courier status is not receipt.
- Inspect dialog defaults accepted = received; damaged units move to damaged stock.
- Exchange wizard: choose accepted lines → pick replacement variants → shows price difference and creates the replacement
  order.

### Settlements

- Fetch by Payment ID; show snapshot version, matched/unmatched lines, per-line amounts.
- Ambiguous/unmatched provider lines require explicit review; no amount-only matching or unverified auto-confirmation.
- Corrections panel requires a reason and displays before/after; corrected allocations are visibly superseded.
- Show allocation history across multiple Payment IDs per order. Current single-payment order columns are a legacy implementation gap, not a compliant summary design.
- Provider field meanings and stable line identity remain OPEN-014 until verified.

## Design language

- Cashmere/warm neutral palette suitable for a women's fashion retailer; rose/plum accents; generous spacing; rounded cards.
- Typography: one sans family; tabular numerals for money.
- Tables become stacked cards on mobile; sticky action bars on forms.
- Accessible focus states, labelled inputs, 44px minimum touch targets, reduced-motion support.
- Empty states with the next action; skeletons during loads; no layout shift.

### Accounting presentation

- Keep operational amounts visually distinct from posted ledger balances and pending accounting events.
- Only show ledger/trial-balance or financial statement figures derived from posted journals and approved mappings. Until the accounting module exists/configuration is approved, show a clear unavailable/pending state, not a computed substitute.
- Manual journal controls, when implemented, are restricted to authorized Admin/Accountant roles and require balanced validated lines.

## Verification checklist for Phase 4

- [ ] Login/logout/switch-store on a phone viewport
- [ ] Create, confirm, dispatch and deliver an order with one item and with multiple items
- [ ] Partial delivery recorded per item; order status rolls up correctly
- [ ] Return: receive physically, inspect, restock accepted units
- [ ] Exchange from an accepted return creates a replacement order
- [ ] Purchase partial receipt updates stock and landed cost
- [ ] Settlement fetch/confirm/correction updates order columns and audit
- [ ] Permission-aware navigation checked with SALES and INVENTORY roles
- [ ] No client-only store filtering
- [ ] Lighthouse mobile ≥ 90 performance/accessibility targets
