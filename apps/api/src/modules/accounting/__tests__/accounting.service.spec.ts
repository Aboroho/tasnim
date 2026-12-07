jest.mock('@prisma/client', () => ({
  AccountingPeriodStatus: { OPEN: 'OPEN', CLOSED: 'CLOSED' },
  JournalEntryStatus: { DRAFT: 'DRAFT', POSTED: 'POSTED', REVERSED: 'REVERSED' },
  PostingRuleStatus: { DRAFT: 'DRAFT', ACTIVE: 'ACTIVE', INACTIVE: 'INACTIVE' },
  JournalSide: { DEBIT: 'DEBIT', CREDIT: 'CREDIT' },
  Prisma: { Decimal: class Decimal { constructor(public value: string) {} } },
}));
jest.mock('../../../common/prisma/prisma.service', () => ({ PrismaService: class PrismaService {} }));
jest.mock('../../../common/services/audit.service', () => ({ AuditService: class AuditService {} }));

import { AccountingService } from '../accounting.service';

const auth = { userId: 'accountant-id', roles: ['ACCOUNTANT'], permissions: ['accounting.journal.post'] } as any;
const balancedLines = [
  { accountId: 'cash', debit: { toString: () => '10.00' }, credit: { toString: () => '0.00' } },
  { accountId: 'sales', debit: { toString: () => '0.00' }, credit: { toString: () => '10.00' } },
];

describe('AccountingService access and source-event safeguards', () => {
  it('denies accounting access to a non-accounting role even if it has a view permission', async () => {
    const service = new AccountingService({ account: { findMany: jest.fn() } } as any, {} as any);
    await expect(service.listAccounts({ roles: ['STAFF'], permissions: ['accounting.view'] } as any))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('records source events through a unique-key upsert with no mutating update payload', async () => {
    const upsert = jest.fn().mockResolvedValue({ id: 'event-id', status: 'PENDING_MAPPING' });
    const service = new AccountingService({} as any, {} as any);
    const tx: any = { accountingEvent: { upsert } };
    const payload = { occurredAt: '2026-12-07T00:00:00.000Z', amount: '12.50' };

    await service.recordEvent(tx, {
      eventKey: 'delivery:one', eventType: 'ORDER_DELIVERED', sourceType: 'OrderDelivery', sourceId: 'one', payload,
    });

    expect(upsert).toHaveBeenCalledWith({
      where: { eventKey: 'delivery:one' },
      create: { eventKey: 'delivery:one', eventType: 'ORDER_DELIVERED', sourceType: 'OrderDelivery', sourceId: 'one', payload, status: 'PENDING_MAPPING' },
      update: {},
    });
  });
});

describe('AccountingService.postJournal reversal handling', () => {
  function setup(originalStatus = 'POSTED') {
    const reversal = {
      id: 'reversal-id', periodId: 'period-id', status: 'DRAFT', reversalOfId: 'original-id',
      period: { status: 'OPEN' }, lines: balancedLines,
    };
    const posted = { ...reversal, status: 'POSTED', postedAt: new Date(), lines: balancedLines };
    const tx: any = {
      $queryRaw: jest.fn(),
      journalEntry: {
        findUnique: jest.fn()
          .mockResolvedValueOnce(reversal)
          .mockResolvedValueOnce({ id: 'original-id', status: originalStatus }),
        update: jest.fn().mockResolvedValueOnce(posted).mockResolvedValueOnce({ id: 'original-id', status: 'REVERSED' }),
      },
    };
    const prisma: any = {
      journalEntry: { findUnique: jest.fn().mockResolvedValue(reversal) },
      $transaction: jest.fn((callback: (transaction: any) => unknown) => callback(tx)),
    };
    const audit: any = { recordAuth: jest.fn().mockResolvedValue(undefined) };
    return { service: new AccountingService(prisma, audit), tx, audit };
  }

  it('posts a balanced reversal and marks its original journal reversed atomically', async () => {
    const { service, tx, audit } = setup();
    const result = await service.postJournal('reversal-id', auth);

    expect(result.status).toBe('POSTED');
    expect(tx.journalEntry.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'original-id' }, data: { status: 'REVERSED' },
    });
    expect(audit.recordAuth).toHaveBeenCalledWith(auth, expect.objectContaining({ action: 'POST' }));
  });

  it('does not post a reversal after its original is no longer posted', async () => {
    const { service, tx } = setup('REVERSED');
    await expect(service.postJournal('reversal-id', auth)).rejects.toMatchObject({ code: 'JOURNAL_NOT_POSTED' });
    expect(tx.journalEntry.update).not.toHaveBeenCalled();
  });
});
