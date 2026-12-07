import type { Prisma } from '@prisma/client';

export function valueAtPayloadPath(payload: Prisma.JsonValue, path: string): unknown {
  let value: unknown = payload;
  for (const part of path.split('.')) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

/** Parse a payload date without accepting JavaScript's rollover of invalid calendar dates. */
export function parseAccountingDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(.+))?$/.exec(value);
  if (!match) return null;
  const datePart = match[1];
  const date = new Date(`${datePart}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== datePart) return null;
  if (match[2] !== undefined && Number.isNaN(new Date(value).getTime())) return null;
  return date;
}
