/**
 * SKU normalization and variant SKU generation.
 *
 * These functions are pure and shared by the API and tests. The algorithm is
 * documented in docs/architecture/sku-normalization.md and must not be changed
 * without a migration plan, because SKUs are referenced by historical records.
 */

const MAX_SEGMENT_LENGTH = 40;

/**
 * Normalize a single SKU segment:
 * 1. Unicode NFKD and strip combining marks (é -> e).
 * 2. Uppercase.
 * 3. Expand `&` to `AND`, `+` to `PLUS`.
 * 4. Replace every character outside [A-Z0-9] with a single hyphen.
 * 5. Collapse repeated hyphens and trim leading/trailing hyphens.
 * 6. Truncate to 40 characters, trimming a trailing hyphen.
 * 7. If the result is empty, return `X` followed by a deterministic code point
 *    digest so that values such as "৩৫" still produce a stable segment.
 */
export function normalizeSkuSegment(raw: string): string {
  const input = (raw ?? '').toString();
  const stripped = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/&/g, 'AND')
    .replace(/\+/g, 'PLUS');

  let out = stripped
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');

  if (out.length > MAX_SEGMENT_LENGTH) {
    out = out.slice(0, MAX_SEGMENT_LENGTH).replace(/-+$/g, '');
  }

  if (!out) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    out = `X${(hash >>> 0).toString(36).toUpperCase()}`;
  }
  return out;
}

/** Normalize a product base SKU. Hyphens are preserved between segments. */
export function normalizeBaseSku(raw: string): string {
  return normalizeSkuSegment(raw);
}

/**
 * Build a variant SKU from a base SKU and attribute values.
 * Values must already be ordered by attribute sortOrder (the API guarantees it).
 * Format: BASE_SKU-VALUE-VALUE.
 */
export function buildVariantSku(baseSku: string, orderedValues: readonly string[]): string {
  const base = normalizeSkuSegment(baseSku) || 'SKU';
  const segments = orderedValues.map((v) => normalizeSkuSegment(v));
  return [base, ...segments].join('-');
}

/** Human readable attribute combination, e.g. "Black / 36". */
export function formatAttributeCombination(values: readonly string[]): string {
  return values.join(' / ');
}

/** Normalize a phone number for comparison (Bangladeshi numbers). */
export function normalizePhone(raw: string): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length === 13) return `0${digits.slice(3)}`;
  if (digits.startsWith('88') && digits.length === 12) return digits.slice(2);
  return digits;
}

/** Loose validation: accepts 01XXXXXXXXX, +8801XXXXXXXXX, 8801XXXXXXXXX. */
export function isValidBdPhone(raw: string): boolean {
  return /^01[3-9]\d{8}$/.test(normalizePhone(raw));
}

/** Digits-only slug for external invoice references. */
export function normalizeInvoiceReference(raw: string): string {
  return (raw ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '-');
}
