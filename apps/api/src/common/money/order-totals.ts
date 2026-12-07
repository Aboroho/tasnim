import { add, compare, multiply, round, subtract } from './decimal-string';

export interface PricedLineInput {
  unitPrice: string;
  quantity: number;
  lineDiscount?: string | null;
}

export interface OrderTotalsInput {
  items: PricedLineInput[];
  orderDiscount?: string | null;
  shippingCharge?: string | null;
  packagingCharge?: string | null;
}

export interface ComputedOrderLine {
  unitPrice: string;
  quantity: number;
  lineDiscount: string;
  lineTotal: string;
}

export interface OrderTotals {
  lines: ComputedOrderLine[];
  subtotal: string;
  orderDiscount: string;
  discountTotal: string;
  shippingCharge: string;
  packagingCharge: string;
  totalAmount: string;
  codAmount: string;
}

/**
 * Pure order pricing used by order creation/update and unit tests.
 * Rounding: each line is rounded to 2dp; totals are the sum of rounded lines.
 * A discount can never make a line or the order total negative.
 */
export function computeOrderTotals(input: OrderTotalsInput): OrderTotals {
  const lines: ComputedOrderLine[] = input.items.map((item) => {
    const unitPrice = round(item.unitPrice, 2);
    const gross = round(multiply(unitPrice, String(item.quantity)), 2);
    const requestedDiscount = round(item.lineDiscount ?? '0', 2);
    const lineDiscount = compare(requestedDiscount, gross) > 0 ? gross : requestedDiscount;
    return {
      unitPrice,
      quantity: item.quantity,
      lineDiscount,
      lineTotal: round(subtract(gross, lineDiscount), 2),
    };
  });

  const subtotal = round(add(...lines.map((l) => l.lineTotal)), 2);
  const requestedOrderDiscount = round(input.orderDiscount ?? '0', 2);
  const orderDiscount = compare(requestedOrderDiscount, subtotal) > 0 ? subtotal : requestedOrderDiscount;
  const discountTotal = round(
    add(orderDiscount, ...lines.map((l) => l.lineDiscount)),
    2,
  );
  const shippingCharge = round(input.shippingCharge ?? '0', 2);
  const packagingCharge = round(input.packagingCharge ?? '0', 2);
  const totalAmount = round(add(subtotal, shippingCharge, packagingCharge), 2);
  // `subtotal` already has line discounts applied; subtract the order-level discount.
  const payable = round(subtract(totalAmount, orderDiscount), 2);
  const finalTotal = compare(payable, '0') < 0 ? '0' : payable;

  return {
    lines,
    subtotal,
    orderDiscount,
    discountTotal,
    shippingCharge,
    packagingCharge,
    totalAmount: finalTotal,
    codAmount: finalTotal,
  };
}
