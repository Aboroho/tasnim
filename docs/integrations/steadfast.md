# Steadfast Courier Integration

Base URL: `https://portal.packzy.com/api/v1` (configurable via `STEADFAST_BASE_URL`).
Headers: `Api-Key`, `Secret-Key`, `Content-Type: application/json`.

## Implemented calls

| Purpose | Method | Path (configurable) |
| --- | --- | --- |
| Create consignment | POST | `/create_order` (`STEADFAST_CREATE_ORDER_PATH`) |
| Status incl. return status | GET | `/status_with_return_status_by_cid/{consignmentId}` (`STEADFAST_STATUS_RETURN_PATH`) |
| Status (basic) | GET | `/status_by_cid/{consignmentId}` |
| Payment by ID | GET | `/payments/{paymentId}` (`STEADFAST_PAYMENT_PATH`) |
| Payments list (10/page) | GET | `/payments?page=N` |
| Ping | GET | `/ping` |

Bulk booking is **not** sent to Steadfast's bulk endpoint: the published bulk payload is not stable enough to trust. Our
`POST /couriers/bookings/bulk` books sequentially, one order per request, with per-order results and idempotency, capped at
50.

## Create-order payload (verified from public docs)

```json
{
  "invoice": "ORD-20261206-0001",
  "recipient_name": "Ayesha Rahman",
  "recipient_phone": "01712345678",
  "recipient_address": "House 12, Road 5, Dhanmondi, Dhaka",
  "cod_amount": 1890,
  "note": "Call before delivery"
}
```

- `invoice` is unique, alphanumeric plus `-`/`_`; we normalise `Order.orderNumber` and enforce uniqueness through
  `CourierBooking.invoiceRef`.
- Phone must be an 11-digit BD number starting `01`; addresses are limited to 250 characters, names to 100.
- Response: `{ status, message, consignment: { consignment_id, invoice, tracking_code, ... status: "in_review" } }`.
- **Writes are not retried automatically** (no provider idempotency key). Retry is an explicit user action on a `FAILED`
  booking; a booking is "claimed" before the call to avoid concurrent duplicate creation.

## Status mapping

`in_review/pending/hold → BOOKED`, `delivered/partial_delivered → DELIVERED`, `cancelled → CANCELLED`,
`*_return_* → RETURNED`, anything else → `IN_TRANSIT` (advisory only).

**Courier status never changes stock.** Dispatch and delivery outcomes are recorded by staff through order endpoints.
A courier "return received" status is informational until goods are physically received in our returns flow.

## Payments / settlement

- `GET /payments` returns `{ items, page }` (the UI sync action processes the selected page; staff can choose the page number) with rows like
  `{ payment_id: "SFC-88213", amount, method, due_bills, paid_bills, charges, total, status_label, created_at, ready_at, paid_at }`.
- The authenticated `POST /settlements/sync?page=N` reads the current provider payments page and recognizes documented
  list containers (`payments`, `items`, `results`, `records`) plus Payment ID spellings (`payment_id`, `paymentId`, `id`).
  Each recognized ID is fetched through the existing detail route and stored as an immutable snapshot. Existing IDs are
  re-fetched idempotently; the response reports created, unchanged, updated, and failed counts. This does not auto-confirm
  allocations. A malformed list response fails without changing records; failed detail requests are returned per ID.
- `GET /payments/{paymentId}` returns a payout object that includes the settled parcels. The exact per-parcel field names are
  **not publicly documented**, so `normalizePaymentPayload()` accepts several aliases:
  - invoice: `invoice`, `invoice_ref`, `invoice_no`, `invoice_number`, `order_number`
  - collected: `collected_amount`, `collected`, `cod_amount`, `cod`, `cash_collected`, `amount`
  - delivery: `delivery_charge(s)`, `delivery_cost`, `delivery_fee`, `charge(s)`
  - return: `return_charge(s)`, `return_cost`, `return_fee`
  - other: `other_deduction(s)`, `other_charge`, `adjustment`, `deduction`
  - net: `net_payable`, `net_amount`, `payable`, `payout`, `net`, `total`
- If no parcel array is found, one payment-level fallback line is created from `amount/charges/total` and stays unmatched for
  manual correction.
- Raw payloads are stored as immutable `CourierSettlementSnapshot` rows with a SHA-256 checksum. Re-fetching an unchanged
  payload is a no-op; re-fetching a confirmed settlement is rejected and must go through corrections.

## Reconciliation rules

1. Match by consignment/tracking via `CourierBooking`, then by invoice against `Order.orderNumber` / booking invoice.
2. Confirmation requires all lines matched unless `allowUnmatched` is explicitly set.
3. **Superseded behavior:** current implementation allows only one active allocation per order. Owner-approved policy requires multiple Payment IDs/allocations per order; redesign allocations and derived order summary without deleting history before calling compliant.
4. Confirmation writes the dedicated `Order` columns (`courierPaymentId`, `courierCollectedAmount`, `courierTotalCharge`,
   `courierReturnCharge`, `courierOtherDeductions`, `courierNetPayable`, `courierSettlementDate`,
   `courierSettlementStatus`, `courierSettlementUpdatedAt`, `courierSettlementBatchId`).
5. Corrections supersede the previous allocation (`isActive=false`, `supersededAt`) and append a
   `CourierSettlementCorrection` with before/after values and a reason.

## Before go-live

- [ ] Book one real parcel and confirm the response shape and status strings
- [ ] Fetch one real Payment ID and compare the normalized lines with the provider dashboard
- [ ] Adjust alias lists if the fields differ; do not guess silently — record the actual payload in the ADR/status docs
- [ ] Verify delivery/return charge behaviour (published comparison: Dhaka 500g ৳65, outside ৳115, 1% COD charge, no return
      charge under Steadfast terms — treat as reference, not billing truth)
- [ ] Confirm API keys are merchant-scoped and rotate them after testing
