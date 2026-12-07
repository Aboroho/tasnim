/**
 * Exact decimal arithmetic on strings using BigInt micro-units (1e-6).
 *
 * Why: money and weighted-average cost must never be computed with binary
 * floating point, and pure domain logic should be testable without loading the
 * Prisma runtime. Persistence converts these strings to Prisma.Decimal.
 */
const SCALE = 6;
const FACTOR = 10n ** BigInt(SCALE);

export type DecimalInput = string | number | bigint | null | undefined;

function normalizeInput(value: DecimalInput): string {
  if (value === null || value === undefined) return '0';
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Invalid decimal input');
    return value.toFixed(SCALE);
  }
  const trimmed = value.trim();
  return trimmed === '' ? '0' : trimmed;
}

export function toMicro(value: DecimalInput): bigint {
  const raw = normalizeInput(value);
  const negative = raw.startsWith('-');
  const [whole, fractionRaw = ''] = raw.replace(/^[+-]/, '').split('.');
  const fraction = (fractionRaw + '0'.repeat(SCALE)).slice(0, SCALE);
  const micro = BigInt(whole || '0') * FACTOR + BigInt(fraction || '0');
  return negative ? -micro : micro;
}

export function fromMicro(micro: bigint, scale = SCALE): string {
  const negative = micro < 0n;
  const abs = negative ? -micro : micro;
  const divisor = 10n ** BigInt(scale);
  const whole = abs / divisor;
  let fraction = (abs % divisor).toString().padStart(scale, '0');
  if (scale > 0) fraction = fraction.replace(/0+$/, '');
  const result = fraction ? `${whole}.${fraction}` : `${whole}`;
  return negative && result !== '0' ? `-${result}` : result;
}

export function add(...values: DecimalInput[]): string {
  return fromMicro(values.reduce<bigint>((acc, v) => acc + toMicro(v), 0n));
}

export function subtract(a: DecimalInput, b: DecimalInput): string {
  return fromMicro(toMicro(a) - toMicro(b));
}

export function multiply(a: DecimalInput, b: DecimalInput): string {
  return fromMicro((toMicro(a) * toMicro(b)) / FACTOR);
}

/** Divide with half-up rounding at `scale` decimal places (default 6). */
export function divide(a: DecimalInput, b: DecimalInput, scale = SCALE): string {
  const numerator = toMicro(a);
  const denominator = toMicro(b);
  if (denominator === 0n) throw new Error('Division by zero');
  const power = 10n ** BigInt(SCALE - scale);
  const scaledNumerator = numerator * FACTOR;
  const result = scaledNumerator / denominator;
  // Round half up on the remaining precision.
  void power;
  const rounded = roundHalfUpMicro(result, scale);
  return fromMicro(rounded);
}

function roundHalfUpMicro(micro: bigint, scale: number): bigint {
  if (scale >= SCALE) return micro;
  const factor = 10n ** BigInt(SCALE - scale);
  const negative = micro < 0n;
  const abs = negative ? -micro : micro;
  const quotient = abs / factor;
  const remainder = abs % factor;
  const rounded = remainder * 2n >= factor ? quotient + 1n : quotient;
  const signed = negative ? -rounded : rounded;
  return signed * factor;
}

/** Half-up rounding to a decimal string at `scale` places. */
export function round(value: DecimalInput, scale = 2): string {
  return fromMicro(roundHalfUpMicro(toMicro(value), scale));
}

export function compare(a: DecimalInput, b: DecimalInput): number {
  const diff = toMicro(a) - toMicro(b);
  return diff === 0n ? 0 : diff > 0n ? 1 : -1;
}

export function isZero(value: DecimalInput): boolean {
  return toMicro(value) === 0n;
}

export function max(a: DecimalInput, b: DecimalInput): string {
  return compare(a, b) >= 0 ? fromMicro(toMicro(a)) : fromMicro(toMicro(b));
}

export function min(a: DecimalInput, b: DecimalInput): string {
  return compare(a, b) <= 0 ? fromMicro(toMicro(a)) : fromMicro(toMicro(b));
}

/** Distribute an amount across weights, keeping the total exact (last row takes remainder). */
export function allocate(amount: DecimalInput, weights: DecimalInput[]): string[] {
  const totalWeight = weights.reduce<bigint>((acc, w) => acc + toMicro(w), 0n);
  const total = toMicro(amount);
  if (totalWeight === 0n) {
    const equal = total / BigInt(weights.length || 1);
    return weights.map((_, index) =>
      fromMicro(index === weights.length - 1 ? total - equal * BigInt(weights.length - 1) : equal),
    );
  }
  let allocated = 0n;
  return weights.map((weight, index) => {
    if (index === weights.length - 1) return fromMicro(total - allocated);
    const share = (total * toMicro(weight)) / totalWeight;
    allocated += share;
    return fromMicro(share);
  });
}
