# Courier settlements and reconciliation

## Domain separation

Courier settlement is the courier's batch remittance to the business. It is not the customer payment record, supplier payment, courier booking, delivery event, or bank cash transaction. Settlement status is independent of order delivery status.

## Data and workflow

Provider Payment ID → immutable raw snapshot version/checksum → validated normalized batch → normalized provider lines → explicit order matching/allocations → reviewer confirmation → accounting event through approved mapping → correction/reversal history. A re-fetch of identical bytes is a no-op; changed confirmed data is not silently overwritten.

Support multiple Payment IDs and multiple allocations per order, multiple orders/lines per payment, partial allocation, unmatched and ambiguous lines. Matching must use verified stable provider identifiers before relying on field aliases. No amount-only automatic match. Store unmatched details and let authorized staff review. Preserve every prior allocation/snapshot/correction.

## Provider contract gate

OPEN-014 remains open: official Steadfast payment detail shape, pagination, field meanings, stable line IDs, signature/webhook authenticity and behavior need verification. Current alias normalization and locally added payments sync are defensive implementation, not proof. `line:index` is not a safe persistent provider identity. Do not automatically confirm fallback/unmatched records.

## Settlement UI

List Payment ID/date/provider state/totals only where field meaning verified, line count, matched/unmatched/conflict amounts, local sync state. Detail expands lines/orders and displays raw snapshot access only with permission, match reason, allocation history, corrections and reconciliation totals. Explicitly distinguish provider amounts from posted accounting balances.

## Current code gaps

Schema/service now permit multiple active allocations across Payment IDs for one order. Allocation rows are append-only per correction; legacy Order settlement summary is derived from active allocations and singular payment/batch fields are null when multiple exist. An additive migration drops the prior unique lineId index; it is not MySQL-applied. Service/API unit coverage tests decimal summary aggregation, but transaction/concurrency behavior remains unverified on MySQL. Provider stable identity is unverified. No accounting posting layer yet.
