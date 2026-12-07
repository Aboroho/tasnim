import { computeOrderTotals } from '../order-totals';

describe('computeOrderTotals', () => {
  it('applies line and order discounts with charges', () => {
    const totals = computeOrderTotals({
      items: [
        { unitPrice: '1890.00', quantity: 2, lineDiscount: '100.00' },
        { unitPrice: '750.50', quantity: 1 },
      ],
      orderDiscount: '50',
      shippingCharge: '80',
      packagingCharge: '20',
    });
    expect(totals.lines[0].lineTotal).toBe('3680');
    expect(totals.lines[1].lineTotal).toBe('750.5');
    expect(totals.subtotal).toBe('4430.5');
    expect(totals.orderDiscount).toBe('50');
    expect(totals.discountTotal).toBe('150');
    expect(totals.totalAmount).toBe('4480.5');
  });

  it('never allows a discount larger than the line', () => {
    const totals = computeOrderTotals({
      items: [{ unitPrice: '100', quantity: 1, lineDiscount: '500' }],
    });
    expect(totals.lines[0].lineTotal).toBe('0');
    expect(totals.totalAmount).toBe('0');
  });

  it('caps an order discount at the subtotal', () => {
    const totals = computeOrderTotals({
      items: [{ unitPrice: '100', quantity: 2 }],
      orderDiscount: '999',
      shippingCharge: '80',
    });
    expect(totals.totalAmount).toBe('80');
    expect(totals.discountTotal).toBe('200');
  });
});
