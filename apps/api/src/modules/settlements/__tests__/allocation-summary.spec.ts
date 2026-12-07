import { summarizeActiveAllocations } from '../allocation-summary';

describe('summarizeActiveAllocations', () => {
  it('sums decimal amounts and omits singular identifiers across multiple payments', () => {
    const summary = summarizeActiveAllocations([
      {
        settlementId: 'batch-1', paymentId: 'PAY-1', collectedAmount: '100.25',
        deliveryCharge: '5', returnCharge: '0', otherDeduction: '0.25', netPayable: '95',
        settlementDate: new Date('2026-12-01T00:00:00Z'),
      },
      {
        settlementId: 'batch-2', paymentId: 'PAY-2', collectedAmount: '20.75',
        deliveryCharge: '1.5', returnCharge: '2', otherDeduction: '0', netPayable: '17.25',
        settlementDate: new Date('2026-12-02T00:00:00Z'),
      },
    ]);
    expect(summary).toEqual({
      paymentId: null,
      settlementId: null,
      collected: '121',
      deliveryCharge: '6.5',
      returnCharge: '2',
      otherDeduction: '0.25',
      netPayable: '112.25',
      settlementDate: new Date('2026-12-01T00:00:00Z'),
    });
  });

  it('returns an empty summary when there are no active allocations', () => {
    expect(summarizeActiveAllocations([])).toEqual({
      paymentId: null,
      settlementId: null,
      collected: '0',
      deliveryCharge: '0',
      returnCharge: '0',
      otherDeduction: '0',
      netPayable: '0',
      settlementDate: null,
    });
  });
});
