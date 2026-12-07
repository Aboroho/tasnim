import { add, compare, round } from './decimal-string';

export interface JournalLineInput {
  accountId: string;
  debit: string;
  credit: string;
  memo?: string | null;
  storeId?: string | null;
}

export interface ValidatedJournal {
  lines: Array<JournalLineInput & { debit: string; credit: string }>;
  totalDebits: string;
  totalCredits: string;
}

export class JournalValidationError extends Error {
  constructor(message: string, readonly code: 'TOO_FEW_LINES' | 'INVALID_AMOUNT' | 'INVALID_SIDE' | 'UNBALANCED') {
    super(message);
    this.name = 'JournalValidationError';
  }
}

/** Validate BDT journal lines using exact decimal strings, never JS float. */
export function validateBalancedJournal(lines: JournalLineInput[]): ValidatedJournal {
  if (lines.length < 2) {
    throw new JournalValidationError('A journal requires at least two lines', 'TOO_FEW_LINES');
  }
  const normalized = lines.map((line) => {
    if (!/^\d+(\.\d{1,2})?$/.test(line.debit) || !/^\d+(\.\d{1,2})?$/.test(line.credit)) {
      throw new JournalValidationError('Journal amounts must be non-negative BDT values with at most 2 decimals', 'INVALID_AMOUNT');
    }
    const debit = round(line.debit, 2);
    const credit = round(line.credit, 2);
    const hasDebit = compare(debit, '0') > 0;
    const hasCredit = compare(credit, '0') > 0;
    if (hasDebit === hasCredit) {
      throw new JournalValidationError('Each journal line must contain exactly one positive debit or credit', 'INVALID_SIDE');
    }
    return { ...line, debit, credit };
  });
  const totalDebits = add(...normalized.map((line) => line.debit));
  const totalCredits = add(...normalized.map((line) => line.credit));
  if (compare(totalDebits, totalCredits) !== 0) {
    throw new JournalValidationError(`Journal is unbalanced: debits ${totalDebits}, credits ${totalCredits}`, 'UNBALANCED');
  }
  return { lines: normalized, totalDebits: round(totalDebits, 2), totalCredits: round(totalCredits, 2) };
}
