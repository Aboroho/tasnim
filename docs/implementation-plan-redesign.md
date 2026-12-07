# Application workflow redesign implementation plan

Date: 2026-12-07

## Existing application review

The repository already contains the Next.js/NestJS/Prisma implementation described in `HANDOFF.md`, `IMPLEMENTATION_STATUS.md`, `docs/architecture/overview.md`, `docs/business/overview.md`, `docs/database/schema.md`, `docs/frontend/ui.md`, and `docs/integrations/steadfast.md`. The API has domain services for catalog, store-scoped ledger inventory, purchasing/receipts, order reservations and dispatch, return inspections, exchanges, courier booking, settlement snapshots/corrections, reports, identity and permissions. Existing rules (append-only movements, stable SKU, business-wide WAC, active-store session scope, etc.) are documented and retained. No destructive schema/data migration is indicated for this presentation/workflow pass.

### Gaps found against the requested experience

- The sidebar is a flat collection, and presents Returns, Exchanges, and Courier as standalone destinations despite those being order workflows. Settlements are not presented as Payments.
- Products render as cards that link away from the list; the required in-place parent/variant hierarchy and focused row actions are missing.
- Inventory is rendered as a variant-flat list. The endpoint paginates variants, which means client-only aggregation could yield partial parent totals; aggregation must be done server-side before parent pagination.
- Purchase/order product selection already has a mobile full-screen catalog picker, but the navigation and parent/variant presentation are inconsistent.
- Shared spacing and component tokens exist, but dense rows, mobile hierarchy, keyboard/focus, feedback, and page taxonomy need cohesive treatment.
- Provider behavior and migration history are governed by the existing docs; this pass does not change any provider contract, inventory rule, financial calculation, or schema.

## Implementation plan

1. **Navigation and page structure** — group routes by Overview, Orders, Catalog, Purchasing, People, Payments, Insight, and Administration. Keep legacy return/exchange/courier routes reachable from order operations or direct links, but remove them from primary navigation. Re-label settlement workspace as Payment list and provide an Add Payment entry point if supported by the existing API.
2. **Main workflows** — make the product list an expandable base-product table with lazy-loaded variants and child actions; show inventory as server-paginated parent aggregates with expandable variant balances; preserve existing order detail return/exchange/courier actions and existing purchase/order selectors.
3. **Reusable UI** — use the current Button/Card/Dialog/Field/TableSkeleton/EmptyState/Toast primitives; add a shared expandable table row pattern and responsive parent/child panels; strengthen focus, reduced-motion, dense table alignment, and mobile spacing globally.
4. **Backend/domain** — add a store-scoped inventory-by-product read projection that sums all corresponding variant balances before pagination, preserving variant-level operation controls and ledger-only writes. Reuse detail endpoint for product children. No domain write path or costing policy changes.
5. **Database/migration** — no schema change or data migration. Existing schema/migrations remain untouched; read projection uses existing indexed relations and active session store.
6. **Permissions/store scope** — all new data remains behind existing `product.view`/`inventory.view` permissions and `StoreContextService`; action visibility follows existing permissions. The browser never supplies authoritative store scope.
7. **Testing and risk** — run API/web type checks, API unit tests, production web build and offline Prisma validation if tooling permits. Verify inventory parent sum and store scoping through review/unit coverage; MySQL/browser/provider runtime tests may remain unavailable in this sandbox. Primary risk is performance of aggregate projection and ensuring pagination is performed on parent products, not variants.

## Assumptions and deferred decisions

Existing approved business rules and provider contract documentation are authoritative. No unresolved money, stock, historical-data, or irreversible-operation policy is changed. For minor UX details, use warm neutral surfaces, restrained rose accent, high-contrast status text, and inline expandable child rows with keyboard-accessible controls.
