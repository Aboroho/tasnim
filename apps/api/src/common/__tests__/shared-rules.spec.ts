import {
  buildVariantSku,
  canTransitionOrder,
  formatMoney,
  formatQuantity,
  isValidBdPhone,
  normalizeBaseSku,
  normalizePhone,
  normalizeSkuSegment,
  toPaisa,
} from '@tasnim/shared';

/**
 * These rules are shared by the API and the web client. SKUs are referenced by
 * historical records, so their normalization must stay stable.
 */
describe('SKU rules', () => {
  it('normalizes accents, symbols and separators deterministically', () => {
    expect(normalizeSkuSegment('Café + Noir')).toBe('CAFE-PLUS-NOIR');
    expect(normalizeSkuSegment('  women’s  shoes  ')).toBe('WOMEN-S-SHOES');
    expect(normalizeSkuSegment('a--b')).toBe('A-B');
  });

  it('truncates long segments without a trailing hyphen', () => {
    const normalized = normalizeSkuSegment('A'.repeat(39) + '-BC');
    expect(normalized.length).toBeLessThanOrEqual(40);
    expect(normalized.endsWith('-')).toBe(false);
  });

  it('falls back to a stable digest when no ASCII characters remain', () => {
    const first = normalizeSkuSegment('৩৫');
    const second = normalizeSkuSegment('৩৫');
    expect(first).toMatch(/^X[0-9A-Z]+$/);
    expect(first).toBe(second);
    expect(normalizeSkuSegment('')).toMatch(/^X[0-9A-Z]+$/);
  });

  it('builds variant SKUs as BASE-VALUE-VALUE', () => {
    expect(normalizeBaseSku('keds-01')).toBe('KEDS-01');
    expect(buildVariantSku('keds-01', ['Black', '36'])).toBe('KEDS-01-BLACK-36');
  });
});

describe('Bangladeshi phone rules', () => {
  it('normalizes every accepted prefix to 01XXXXXXXXX', () => {
    expect(normalizePhone('+8801712345678')).toBe('01712345678');
    expect(normalizePhone('8801812345678')).toBe('01812345678');
    expect(normalizePhone('019-1234-5678')).toBe('01912345678');
    expect(isValidBdPhone('+8801712345678')).toBe(true);
  });

  it('rejects non-mobile and malformed numbers', () => {
    expect(isValidBdPhone('01212345678')).toBe(false);
    expect(isValidBdPhone('0171234567')).toBe(false);
    expect(isValidBdPhone('abcdefghijk')).toBe(false);
  });
});

describe('money formatting', () => {
  it('converts decimal strings to integer paisa without floats', () => {
    expect(toPaisa('1234.56')).toBe(123456n);
    expect(toPaisa('0.05')).toBe(5n);
    expect(toPaisa('-0.05')).toBe(-5n);
    expect(toPaisa(null)).toBe(0n);
  });

  it('formats paisa with grouping and two decimals', () => {
    expect(formatMoney('1234.5')).toBe('৳1,234.50');
    expect(formatMoney(-0.05)).toBe('৳-0.05');
    expect(formatMoney('0', { currency: false })).toBe('0.00');
  });

  it('trims insignificant quantity zeros', () => {
    expect(formatQuantity('12.500')).toBe('12.5');
    expect(formatQuantity('1200')).toBe('1,200');
    expect(formatQuantity('0.0000')).toBe('0');
  });
});

describe('order status transitions', () => {
  it('allows the documented forward path and blocks unsafe jumps', () => {
    expect(canTransitionOrder('PENDING', 'CONFIRMED')).toBe(true);
    expect(canTransitionOrder('CONFIRMED', 'ON_HOLD')).toBe(true);
    expect(canTransitionOrder('CONFIRMED', 'DISPATCHED')).toBe(true);
    expect(canTransitionOrder('DISPATCHED', 'PARTIALLY_DELIVERED')).toBe(true);
    expect(canTransitionOrder('PARTIALLY_DELIVERED', 'DELIVERED')).toBe(true);
  });

  it('refuses self transitions and closing a cancelled order', () => {
    expect(canTransitionOrder('CONFIRMED', 'CONFIRMED')).toBe(false);
    expect(canTransitionOrder('CANCELLED', 'CONFIRMED')).toBe(false);
    expect(canTransitionOrder('DELIVERED', 'DISPATCHED')).toBe(false);
  });
});
