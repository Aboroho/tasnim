import { validateBalancedJournal } from '../journal';

describe('validateBalancedJournal', () => {
  it('accepts balanced decimal lines without float arithmetic', () => {
    expect(validateBalancedJournal([
      { accountId: 'cash', debit: '12500.10', credit: '0' },
      { accountId: 'receivable', debit: '0', credit: '12500.10' },
    ])).toMatchObject({ totalDebits: '12500.1', totalCredits: '12500.1' });
  });

  it('rejects unbalanced totals', () => {
    expect(() => validateBalancedJournal([
      { accountId: 'cash', debit: '10.00', credit: '0' },
      { accountId: 'sales', debit: '0', credit: '9.99' },
    ])).toThrow(expect.objectContaining({ code: 'UNBALANCED' }));
  });

  it('rejects a line with both debit and credit or neither', () => {
    for (const line of [
      { accountId: 'a', debit: '1', credit: '1' },
      { accountId: 'a', debit: '0', credit: '0' },
    ]) {
      expect(() => validateBalancedJournal([line, { accountId: 'b', debit: '0', credit: '1' }]))
        .toThrow(expect.objectContaining({ code: 'INVALID_SIDE' }));
    }
  });

  it('rejects floats encoded with more than two decimal places', () => {
    expect(() => validateBalancedJournal([
      { accountId: 'a', debit: '1.001', credit: '0' },
      { accountId: 'b', debit: '0', credit: '1.001' },
    ])).toThrow(expect.objectContaining({ code: 'INVALID_AMOUNT' }));
  });
});
