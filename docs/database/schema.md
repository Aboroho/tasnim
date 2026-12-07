# Database

Engine: **MySQL 8**, dialect `mysql`, Prisma 6.19.3. Source of truth: `apps/api/prisma/schema.prisma` (64 models,
29 enums at baseline; current un-deployed schema has 71 models/35 enums including accounting and posting-rule tables, separate nullable order discount and multi-allocation history). Initial DDL: `apps/api/prisma/migrations/20261206000000_init/migration.sql`; proposed additive migrations are under `apps/api/prisma/migrations/20261207*`. They have not been applied to MySQL.

> The schema has been parsed and the initial migration was applied to MySQL 8.4 in CI (run 47771489867). This sandbox does
> not include MySQL; the new parent-first inventory projection still requires an isolated-database runtime check. Verify
> collation, FK behaviour and raw SQL on the deployment target before production.

## Conventions

- Primary keys are UUID `CHAR(36)`; money is `DECIMAL(14,2)`, unit cost/WAC `DECIMAL(20,6)`.
- Every business table carries `createdAt`/`updatedAt`; historical rows are never deleted when referenced.
- Join tables use composite primary keys and scalar foreign keys (bulk-friendly).
- Indexes target the filters actually used (store + status, reference lookups, dates, phone, SKU, settlement payment).

## Domain clusters

### Identity & access
`User`, `Role`, `Permission`, `RolePermission`, `UserRole`, `UserStore`, `Session`, `Employee`.
Permissions are strings (`order.dispatch`, `settlement.correct`, …) seeded from `@tasnim/shared`; roles are editable.

### Stores & catalog
`Store`, `Category`, `Brand`, `Attribute`, `AttributeValue`, `Product`, `ProductAttribute`, `ProductImage`,
`ProductVariant`, `VariantAttributeValue`.
- `Product.baseSku` unique and immutable once variants exist.
- `ProductVariant.sku` unique; generated as `BASE-COLOR-SIZE` by `buildVariantSku`.
- Variants link one value per attribute (`@@id([variantId, attributeId])`).

### Inventory & cost
`InventoryBalance` (one row per store+variant: `onHand`, `reserved`, `damaged`, `awaitingInspection`, `withCourier`,
`inTransitOut`, `version`), `InventoryMovement` (append-only deltas + after-balances), `VariantCost` (business-wide
`averageCost`, `totalQuantity`, `totalValue`), `VariantCostLedgerEntry`, `StockReservation`, `StockAdjustment(Item)`,
`StockTransfer(Item)`, `StockInspection`.

**Available is derived**: `onHand - reserved`. It is deliberately not a stored column, so it cannot drift.

### Purchasing
`Supplier`, `Purchase`, `PurchaseItem`, `PurchaseReceipt`, `PurchaseReceiptItem`, `PurchaseAdditionalCost`,
`PurchaseCostAllocation`.
- Receipts capture `receivedQty`, `damagedQty`, `rejectedQty`, `unitCost`, `landedUnitCost`.
- Additional costs are allocated by EXTENDED_VALUE, QUANTITY, EQUAL or DIRECT; allocations lock once receiving starts.

### Sales
`Customer`, `SalesChannel`, `Order`, `OrderItem`, `OrderItemDeliveryOutcome`, `OrderStatusHistory`, `OrderNote`,
`DeliveryEvent`.
- `Order` snapshots customer name/phone/address and channel, plus totals, COD/paid amounts, and legacy dedicated settlement
  summary columns: `courierPaymentId`, `courierCollectedAmount`, `courierTotalCharge`, `courierReturnCharge`,
  `courierOtherDeductions`, `courierNetPayable`, `courierSettlementDate`, `courierSettlementStatus`,
  `courierSettlementUpdatedAt`, `courierSettlementBatchId`. These are now derived from active allocation history; singular payment/batch identifiers are null when multiple IDs exist. `Order.orderDiscount` is nullable: new orders persist it separately, while pre-existing rows remain NULL to avoid guessing a discount split. `discountTotal` remains a combined reporting total.
- `OrderItem` snapshots `productName`, `variantSku`, `unitPrice`, `unitCostSnapshot`, discounts, and tracks
  `deliveredQty`, `returnedQty`, `refusedQty`, `damagedQty`, `lostQty` + `deliveryOutcome`.

### Returns & exchanges
`Return`, `ReturnItem`, `ReturnInspection`, `Exchange`, `ExchangeItem`.
Statuses: REQUESTED → EXPECTED → RECEIVED → INSPECTED/ACCEPTED/REJECTED/CLOSED (or CANCELLED). `Return.source` distinguishes
courier vs customer returns. Exchange links the return, the original order and a separate replacement order.

### Courier & settlements
`CourierProvider`, `CourierBooking`, `CourierTrackingEvent`, `CourierSettlement`, `CourierSettlementSnapshot`,
`CourierSettlementLine`, `CourierSettlementAllocation`, `CourierSettlementCorrection`.
- Snapshot raw payloads are append-only (`version` + checksum).
- A settlement is unique per `(providerId, paymentId)`.
- Provider lines retain one unique providerLineKey per settlement. Allocation rows are append-only snapshots per line (multiple historical rows allowed); service serializes per-line updates and permits multiple active allocations across different Payment IDs for one order. `lineId` unique constraint is removed by an additive migration. Provider line identity is still not verified as stable; automatic confirmation remains gated by OPEN-014.

### Accounting
`Account`, `AccountingPeriod`, `AccountingEvent`, `PostingRule`, `PostingRuleLine`, `JournalEntry`, `JournalLine`. The API supports account creation, annual July–June periods, balanced manual draft/post, guarded period close, pending-event capture, accountant-controlled effective-dated posting-rule drafts/activation and event processing (the highest active version whose date window matches is selected), and reversal drafts. No default chart or mappings are seeded. An event with no active applicable rule remains pending; posted journals are reversed through a separately approved draft, not edited in place.

### Platform
`SystemSetting`, `FileAttachment`, `Notification`, `AuditLog`, `DocumentSequence`, `IdempotencyRequest`, `SyncJob`.
`AuditLog` is insert-only from the application.

## Raw SQL notes

Reports use `DATE_FORMAT` for daily/monthly buckets and a delivered-revenue join (`deliveredQty * unitPrice`). Both are MySQL
8 specific and are parameterised with `Prisma.sql`. Review `EXPLAIN` with real data during Phase 4.

## Approved schema work not yet present

Posting-rule configuration/processor tables, supplier invoice/payment/allocation models and explicit transfer transit-in custody remain absent. The accounting, order-discount and settlement-allocation migrations are generated additive proposals only and are not MySQL-applied. See `docs/decisions/BUSINESS-POLICY-REVIEW.md` for historical-data risks; no automatic decomposition/revaluation/backfill is authorized.

## Migration workflow

```bash
cd apps/api
pnpm prisma:generate          # needs Prisma engines
pnpm prisma:migrate           # dev
pnpm prisma:deploy            # production
pnpm prisma:seed              # idempotent reference data
```

Offline fallback (no engine binaries):

```bash
cd apps/api
node scripts/offline-prisma.mjs validate
node scripts/offline-prisma.mjs types
node scripts/offline-prisma.mjs sql > prisma/migrations/<name>/migration.sql
```
