/**
 * Shared domain vocabulary used by the API, the web app and tests.
 * The API is the source of truth for enforcement; these values keep the two
 * applications aligned and are mirrored by the Prisma enums in apps/api.
 */

export const USER_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const VARIANT_STATUSES = ['ACTIVE', 'INACTIVE', 'ARCHIVED'] as const;
export type VariantStatus = (typeof VARIANT_STATUSES)[number];

export const ATTRIBUTE_TYPES = ['TEXT', 'SELECT'] as const;
export type AttributeType = (typeof ATTRIBUTE_TYPES)[number];

export const PURCHASE_STATUSES = [
  'DRAFT',
  'CONFIRMED',
  'PARTIALLY_RECEIVED',
  'FULLY_RECEIVED',
  'COMPLETED',
  'CANCELLED',
] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

export const TRANSFER_STATUSES = [
  'DRAFT',
  'DISPATCHED',
  'IN_TRANSIT',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const ADJUSTMENT_REASONS = [
  'COUNT_CORRECTION',
  'DAMAGE',
  'LOSS',
  'FOUND',
  'SAMPLE',
  'OTHER',
] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

/** Internal order lifecycle. Courier status is deliberately a separate axis. */
export const ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'ON_HOLD',
  'DISPATCHED',
  'PARTIALLY_DELIVERED',
  'DELIVERED',
  'RETURNED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'ON_HOLD', 'CANCELLED'],
  CONFIRMED: ['DISPATCHED', 'ON_HOLD', 'CANCELLED'],
  ON_HOLD: ['CONFIRMED', 'CANCELLED'],
  DISPATCHED: ['PARTIALLY_DELIVERED', 'DELIVERED', 'RETURNED'],
  PARTIALLY_DELIVERED: ['DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  RETURNED: [],
  CANCELLED: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false;
  return ORDER_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

export const ITEM_DELIVERY_OUTCOMES = [
  'PENDING',
  'DELIVERED',
  'RETURNED',
  'REFUSED',
  'DAMAGED',
  'LOST',
] as const;
export type ItemDeliveryOutcome = (typeof ITEM_DELIVERY_OUTCOMES)[number];

export const RETURN_STATUSES = [
  'REQUESTED',
  'EXPECTED',
  'RECEIVED',
  'INSPECTED',
  'ACCEPTED',
  'REJECTED',
  'CLOSED',
  'CANCELLED',
] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const RETURN_REASONS = [
  'CUSTOMER_REFUSED',
  'WRONG_SIZE',
  'WRONG_ITEM',
  'DAMAGED',
  'NOT_AS_DESCRIBED',
  'COURIER_RETURN',
  'OTHER',
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_CONDITIONS = ['SELLABLE', 'DAMAGED', 'UNSELLABLE'] as const;
export type ReturnCondition = (typeof RETURN_CONDITIONS)[number];

export const EXCHANGE_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REPLACEMENT_RESERVED',
  'REPLACEMENT_DISPATCHED',
  'COMPLETED',
  'CANCELLED',
] as const;
export type ExchangeStatus = (typeof EXCHANGE_STATUSES)[number];

export const COURIER_BOOKING_STATUSES = [
  'PENDING',
  'BOOKED',
  'FAILED',
  'IN_TRANSIT',
  'DELIVERED',
  'RETURNED',
  'CANCELLED',
] as const;
export type CourierBookingStatus = (typeof COURIER_BOOKING_STATUSES)[number];

export const COURIER_SETTLEMENT_STATUSES = [
  'DRAFT',
  'PREVIEWED',
  'CONFIRMED',
  'PARTIALLY_MATCHED',
  'CORRECTED',
  'FAILED',
] as const;
export type CourierSettlementStatus = (typeof COURIER_SETTLEMENT_STATUSES)[number];

export const SETTLEMENT_MATCH_STATUSES = [
  'MATCHED',
  'UNMATCHED',
  'CONFLICT',
  'IGNORED',
] as const;
export type SettlementMatchStatus = (typeof SETTLEMENT_MATCH_STATUSES)[number];

export const SETTLEMENT_LINE_STATUSES = [
  'UNMATCHED',
  'MATCHED',
  'CONFLICT',
  'IGNORED',
] as const;

export const INVENTORY_MOVEMENT_TYPES = [
  'PURCHASE_RECEIPT',
  'PURCHASE_RECEIPT_REVERSAL',
  'SALE_RESERVE',
  'SALE_RESERVATION_RELEASE',
  'SALE_DISPATCH',
  'SALE_RETURN_PENDING_INSPECTION',
  'SALE_RETURN_ACCEPTED',
  'SALE_RETURN_REJECTED',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'TRANSFER_CANCEL',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'DAMAGE',
  'OPENING_BALANCE',
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const AUDIT_ACTIONS = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'ARCHIVE',
  'LOGIN',
  'LOGOUT',
  'STORE_SWITCH',
  'STATUS_CHANGE',
  'DISPATCH',
  'RECEIVE',
  'CANCEL',
  'CONFIRM',
  'CORRECT',
  'FETCH',
  'BOOK',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const PAYMENT_METHODS = ['COD', 'CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
