import { parseAccountingDate, valueAtPayloadPath } from '../accounting-mapping';

describe('accounting posting payload mapping helpers', () => {
  it('reads nested fields while refusing to traverse arrays or primitives', () => {
    const payload = { occurredAt: '2026-12-07T12:00:00.000Z', totals: { netPayable: '125.50' }, lines: [{ amount: '2.00' }] };
    expect(valueAtPayloadPath(payload, 'totals.netPayable')).toBe('125.50');
    expect(valueAtPayloadPath(payload, 'missing.value')).toBeUndefined();
    expect(valueAtPayloadPath(payload, 'lines.0.amount')).toBeUndefined();
  });

  it('parses date-only and ISO timestamp strings into their calendar date', () => {
    expect(parseAccountingDate('2026-12-07')?.toISOString()).toBe('2026-12-07T00:00:00.000Z');
    expect(parseAccountingDate('2026-12-07T23:59:59.000Z')?.toISOString()).toBe('2026-12-07T00:00:00.000Z');
  });

  it('rejects invalid calendar dates and malformed timestamps instead of rolling them over', () => {
    for (const value of ['2026-02-30', '2026-13-01', '2026-12-07garbage', '2026-12-07Tbad', null, 20261207]) {
      expect(parseAccountingDate(value)).toBeNull();
    }
  });
});
