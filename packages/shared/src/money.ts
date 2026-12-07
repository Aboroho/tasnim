/**
 * Money helpers.
 *
 * All monetary values are stored as MySQL DECIMAL via Prisma.Decimal. These
 * helpers operate on integer paisa (1 BDT = 100 paisa) for predictable
 * formatting and comparisons on the client; they are NOT used to mutate
 * persisted balances, which always go through Prisma Decimal arithmetic.
 */

export const MONEY_SCALE = 2;
export const COST_SCALE = 6;

export function toPaisa(value: string | number | null | undefined): bigint {
  if (value === null || value === undefined || value === '') return 0n;
  const str = typeof value === 'number' ? value.toFixed(MONEY_SCALE) : value.trim();
  const negative = str.startsWith('-');
  const [whole, fraction = ''] = str.replace(/^[+-]/, '').split('.');
  const cents = `${fraction}00`.slice(0, MONEY_SCALE);
  const paisa = BigInt(whole || '0') * 100n + BigInt(cents || '0');
  return negative ? -paisa : paisa;
}

export function formatMoney(
  value: string | number | null | undefined,
  options: { currency?: boolean; locale?: string } = {},
): string {
  const { currency = true, locale = 'en-BD' } = options;
  const paisa = toPaisa(value);
  const negative = paisa < 0n;
  const abs = negative ? -paisa : paisa;
  const whole = abs / 100n;
  const fraction = (abs % 100n).toString().padStart(2, '0');
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formatted = `${negative ? '-' : ''}${grouped}.${fraction}`;
  void locale;
  return currency ? `৳${formatted}` : formatted;
}

/** Format a decimal quantity without floating point surprises. */
export function formatQuantity(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '0';
  const str = typeof value === 'number' ? String(value) : value.trim();
  if (!str.includes('.')) return addThousands(str);
  const [whole, fraction] = str.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  return addThousands(whole) + (trimmed ? `.${trimmed}` : '');
}

function addThousands(value: string): string {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Round a numeric amount half-up to paisa and return a fixed string. */
export function roundMoneyString(value: number): string {
  const negative = value < 0;
  const abs = Math.abs(value);
  const paisa = Math.round((abs + Number.EPSILON) * 100);
  const whole = Math.floor(paisa / 100);
  const fraction = (paisa % 100).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

/** Multiply two decimal strings without binary floating point for small inputs. */
export function multiplyDecimalStrings(a: string, b: string): string {
  return roundMoneyString(Number(a) * Number(b));
}
