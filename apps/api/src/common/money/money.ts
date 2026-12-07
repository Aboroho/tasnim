import { Prisma } from '@prisma/client';
import { round } from './decimal-string';

/** Convert any decimal-ish input into a Prisma Decimal with 2dp (money). */
export function money(value: string | number | Prisma.Decimal | null | undefined): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) {
    return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  }
  return new Prisma.Decimal(round(value ?? 0, 2));
}

/** Convert any decimal-ish input into a Prisma Decimal with 6dp (unit cost). */
export function cost(value: string | number | Prisma.Decimal | null | undefined): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) {
    return value.toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
  }
  return new Prisma.Decimal(round(value ?? 0, 6));
}

/** Sum Prisma decimals without floating point. */
export function sumMoney(values: Array<Prisma.Decimal | string | number>): Prisma.Decimal {
  return values.reduce<Prisma.Decimal>((acc, value) => acc.plus(money(value)), new Prisma.Decimal(0));
}

/** Sum unit costs at 6dp. */
export function sumCost(values: Array<Prisma.Decimal | string | number>): Prisma.Decimal {
  return values.reduce<Prisma.Decimal>((acc, value) => acc.plus(cost(value)), new Prisma.Decimal(0));
}

export function decimalToString(value: Prisma.Decimal | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value.toString();
}

/**
 * Business-wide weighted average cost after receiving `incomingQty` at
 * `incomingUnitCost`. Returns the new state at 6dp precision.
 */
export function computeWeightedAverage(input: {
  existingQuantity: number;
  existingAverageCost: string | Prisma.Decimal;
  incomingQuantity: number;
  incomingUnitCost: string | Prisma.Decimal;
}): { quantity: number; averageCost: string; totalValue: string } {
  const existingQty = Math.max(0, input.existingQuantity);
  const existingAvg = new Prisma.Decimal(input.existingAverageCost.toString());
  const incomingQty = Math.max(0, input.incomingQuantity);
  const incomingAvg = new Prisma.Decimal(input.incomingUnitCost.toString());

  const existingValue = existingAvg.mul(existingQty);
  const incomingValue = incomingAvg.mul(incomingQty);
  const totalQty = existingQty + incomingQty;
  const totalValue = existingValue.plus(incomingValue);
  const average =
    totalQty === 0 ? new Prisma.Decimal(0) : totalValue.div(totalQty).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);

  return {
    quantity: totalQty,
    averageCost: average.toString(),
    totalValue: totalValue.toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP).toString(),
  };
}
