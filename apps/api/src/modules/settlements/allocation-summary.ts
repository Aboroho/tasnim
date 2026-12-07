import { add } from '../../common/money/decimal-string';

export interface ActiveAllocationAmounts {
  settlementId: string;
  paymentId: string;
  collectedAmount: string;
  deliveryCharge: string;
  returnCharge: string;
  otherDeduction: string;
  netPayable: string;
  settlementDate: Date | null;
}

export interface OrderSettlementSummary {
  paymentId: string | null;
  settlementId: string | null;
  collected: string;
  deliveryCharge: string;
  returnCharge: string;
  otherDeduction: string;
  netPayable: string;
  settlementDate: Date | null;
}

/** Derive the legacy order summary from immutable active allocations. */
export function summarizeActiveAllocations(allocations: ActiveAllocationAmounts[]): OrderSettlementSummary {
  if (allocations.length === 0) {
    return {
      paymentId: null,
      settlementId: null,
      collected: '0',
      deliveryCharge: '0',
      returnCharge: '0',
      otherDeduction: '0',
      netPayable: '0',
      settlementDate: null,
    };
  }
  const paymentIds = [...new Set(allocations.map((allocation) => allocation.paymentId))];
  const settlementIds = [...new Set(allocations.map((allocation) => allocation.settlementId))];
  return {
    paymentId: paymentIds.length === 1 ? paymentIds[0] : null,
    settlementId: settlementIds.length === 1 ? settlementIds[0] : null,
    collected: allocations.reduce((total, allocation) => add(total, allocation.collectedAmount), '0'),
    deliveryCharge: allocations.reduce((total, allocation) => add(total, allocation.deliveryCharge), '0'),
    returnCharge: allocations.reduce((total, allocation) => add(total, allocation.returnCharge), '0'),
    otherDeduction: allocations.reduce((total, allocation) => add(total, allocation.otherDeduction), '0'),
    netPayable: allocations.reduce((total, allocation) => add(total, allocation.netPayable), '0'),
    settlementDate: allocations.find((allocation) => allocation.settlementDate)?.settlementDate ?? null,
  };
}
