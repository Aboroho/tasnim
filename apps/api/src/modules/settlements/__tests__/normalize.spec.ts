import { normalizePaymentPayload } from '../settlements.service';

describe('normalizePaymentPayload', () => {
  it('reads payment-level fallback lines when no parcel lines are present', () => {
    const normalized = normalizePaymentPayload('SFC-88213', {
      payment_id: 'SFC-88213',
      amount: '12500.00',
      charges: '450.00',
      total: '12050.00',
      status_label: 'Paid',
      paid_at: '2026-12-01T10:00:00Z',
    });
    expect(normalized.settlementDate?.toISOString()).toBe('2026-12-01T10:00:00.000Z');
    expect(normalized.lines).toHaveLength(1);
    expect(normalized.lines[0].collected.toString()).toBe('12500');
    expect(normalized.lines[0].deliveryCharge.toString()).toBe('450');
    expect(normalized.lines[0].netPayable.toString()).toBe('12050');
    expect(normalized.lines[0].invoice).toBeNull();
  });

  it('normalizes nested parcel lines defensively', () => {
    const normalized = normalizePaymentPayload('SFC-1', {
      data: {
        orders: [
          {
            invoice: 'ORD-20261201-0001',
            consignment_id: '12345',
            collected_amount: '1890',
            delivery_charge: '65',
            return_charge: '0',
            other_deduction: '15',
            net: '1810',
          },
          {
            order: { invoice: 'ORD/2026/2', cod_amount: '750.50', delivery_charge: '115' },
          },
        ],
      },
    });
    expect(normalized.lines).toHaveLength(2);
    expect(normalized.lines[0].providerLineKey).toBe('invoice:ORD-20261201-0001');
    expect(normalized.lines[0].netPayable.toString()).toBe('1810');
    expect(normalized.lines[1].providerLineKey).toBe('invoice:ORD-2026-2');
    expect(normalized.lines[1].netPayable.toString()).toBe('635.5');
  });

  it('does not throw on an unexpected payload shape', () => {
    const normalized = normalizePaymentPayload('X', { data: null, weird: [1, 2, 3] });
    expect(normalized.lines).toHaveLength(0);
    expect(normalized.settlementDate).toBeNull();
  });
});
