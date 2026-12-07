import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma, AccountingPeriodStatus, JournalEntryStatus, PostingRuleStatus, JournalSide } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import type { AuthContext } from '../../common/auth/auth.types';
import { validateBalancedJournal, JournalValidationError } from '../../common/money/journal';
import { compare } from '../../common/money/decimal-string';
import { parseAccountingDate, valueAtPayloadPath } from './accounting-mapping';
import type {
  CloseAccountingPeriodDto,
  CreateAccountDto,
  CreateAccountingPeriodDto,
  CreateManualJournalDto,
} from './dto/accounting.dto';

@Injectable()
export class AccountingService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private authorize(auth: AuthContext, permission: string) {
    const hasRole = auth.roles.includes('ADMIN') || auth.roles.includes('ACCOUNTANT');
    const hasPermission = auth.permissions.includes('*') || auth.permissions.includes(permission);
    if (!hasRole || !hasPermission) throw Errors.forbidden('Accounting access is restricted to authorized Admin/Accountant users');
  }

  async listAccounts(auth: AuthContext) {
    this.authorize(auth, 'accounting.view');
    return this.prisma.account.findMany({ orderBy: { code: 'asc' } });
  }

  async createAccount(dto: CreateAccountDto, auth: AuthContext) {
    this.authorize(auth, 'accounting.configure');
    const account = await this.prisma.account.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        accountType: dto.accountType,
        description: dto.description?.trim() || null,
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE', entityType: 'Account', entityId: account.id,
      after: { code: account.code, name: account.name, accountType: account.accountType },
    });
    return account;
  }

  async listPeriods(auth: AuthContext) {
    this.authorize(auth, 'accounting.view');
    return this.prisma.accountingPeriod.findMany({ orderBy: { startDate: 'desc' } });
  }

  async createFiscalYear(dto: CreateAccountingPeriodDto, auth: AuthContext) {
    this.authorize(auth, 'accounting.configure');
    const startDate = new Date(Date.UTC(dto.fiscalYearStart, 6, 1));
    const endDate = new Date(Date.UTC(dto.fiscalYearStart + 1, 5, 30));
    const name = `FY ${dto.fiscalYearStart}-${String(dto.fiscalYearStart + 1).slice(-2)}`;
    const period = await this.prisma.accountingPeriod.create({
      data: { name, startDate, endDate, status: AccountingPeriodStatus.OPEN },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE', entityType: 'AccountingPeriod', entityId: period.id,
      after: { name, startDate, endDate, status: period.status },
    });
    return period;
  }

  async closePeriod(id: string, dto: CloseAccountingPeriodDto, auth: AuthContext) {
    this.authorize(auth, 'accounting.period.close');
    const period = await this.prisma.accountingPeriod.findUnique({ where: { id } });
    if (!period) throw Errors.notFound('Accounting period');
    const closed = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM AccountingPeriod WHERE id = ${id} FOR UPDATE`;
      const current = await tx.accountingPeriod.findUnique({ where: { id } });
      if (!current) throw Errors.notFound('Accounting period');
      if (current.status !== AccountingPeriodStatus.OPEN) throw Errors.conflict('Accounting period is already closed', 'ACCOUNTING_PERIOD_CLOSED');
      const drafts = await tx.journalEntry.count({ where: { periodId: id, status: JournalEntryStatus.DRAFT } });
      if (drafts > 0) throw Errors.conflict('Post or remove draft journals before closing this period', 'ACCOUNTING_PERIOD_HAS_DRAFTS');
      return tx.accountingPeriod.update({
        where: { id }, data: { status: AccountingPeriodStatus.CLOSED, closedAt: new Date(), closedById: auth.userId },
      });
    });
    await this.audit.recordAuth(auth, {
      action: 'CLOSE', entityType: 'AccountingPeriod', entityId: id,
      before: { status: period.status }, after: { status: closed.status, closedAt: closed.closedAt }, reason: dto.reason,
    });
    return closed;
  }

  async listJournals(auth: AuthContext) {
    this.authorize(auth, 'accounting.view');
    return this.prisma.journalEntry.findMany({
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      include: { period: true, lines: { include: { account: { select: { id: true, code: true, name: true } } } } },
      take: 100,
    });
  }

  async listPendingEvents(auth: AuthContext) {
    this.authorize(auth, 'accounting.view');
    return this.prisma.accountingEvent.findMany({
      where: { status: { in: ['PENDING_MAPPING', 'FAILED'] } },
      orderBy: { createdAt: 'asc' }, take: 200,
    });
  }

  async createManualJournal(dto: CreateManualJournalDto, auth: AuthContext) {
    this.authorize(auth, 'accounting.journal.create');
    let validated;
    try {
      validated = validateBalancedJournal(dto.lines);
    } catch (error) {
      if (error instanceof JournalValidationError) throw Errors.validation(error.message);
      throw error;
    }
    const date = new Date(`${dto.entryDate}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dto.entryDate) {
      throw Errors.validation('Entry date is not a valid calendar date');
    }
    const [period, accounts] = await Promise.all([
      this.prisma.accountingPeriod.findFirst({
        where: { status: AccountingPeriodStatus.OPEN, startDate: { lte: date }, endDate: { gte: date } },
      }),
      this.prisma.account.findMany({
        where: { id: { in: validated.lines.map((line) => line.accountId) }, isActive: true },
        select: { id: true },
      }),
    ]);
    if (!period) throw Errors.conflict('No open accounting period covers this date', 'ACCOUNTING_PERIOD_REQUIRED');
    if (accounts.length !== new Set(validated.lines.map((line) => line.accountId)).size) {
      throw Errors.validation('Every journal line must reference an active account');
    }
    const journal = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM AccountingPeriod WHERE id = ${period.id} FOR UPDATE`;
      const currentPeriod = await tx.accountingPeriod.findUnique({ where: { id: period.id } });
      if (!currentPeriod || currentPeriod.status !== AccountingPeriodStatus.OPEN) {
        throw Errors.conflict('The accounting period is no longer open', 'ACCOUNTING_PERIOD_CLOSED');
      }
      return tx.journalEntry.create({
        data: {
          reference: `MAN-${randomUUID()}`,
          entryDate: date,
          description: dto.description.trim(),
          periodId: period.id,
          createdById: auth.userId,
          currency: 'BDT',
          status: JournalEntryStatus.DRAFT,
          lines: {
            create: validated.lines.map((line) => ({
              accountId: line.accountId,
              debit: new Prisma.Decimal(line.debit),
              credit: new Prisma.Decimal(line.credit),
              memo: line.memo?.trim() || null,
              storeId: line.storeId ?? null,
            })),
          },
        },
        include: { lines: true, period: true },
      });
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE', entityType: 'JournalEntry', entityId: journal.id,
      after: { reference: journal.reference, entryDate: dto.entryDate, totalDebits: validated.totalDebits, totalCredits: validated.totalCredits },
    });
    return journal;
  }

  async reverseJournal(id: string, reason: string, auth: AuthContext) {
    this.authorize(auth, 'accounting.journal.create');
    const original = await this.prisma.journalEntry.findUnique({
      where: { id }, include: { lines: true },
    });
    if (!original) throw Errors.notFound('Journal entry');
    if (original.status !== JournalEntryStatus.POSTED) throw Errors.conflict('Only a posted journal can be reversed', 'JOURNAL_NOT_POSTED');
    const existing = await this.prisma.journalEntry.findFirst({ where: { reversalOfId: id } });
    if (existing) throw Errors.conflict('A reversal already exists for this journal', 'JOURNAL_REVERSAL_EXISTS');
    const entryDate = new Date();
    const period = await this.prisma.accountingPeriod.findFirst({
      where: { status: AccountingPeriodStatus.OPEN, startDate: { lte: entryDate }, endDate: { gte: entryDate } },
    });
    if (!period) throw Errors.conflict('No open accounting period is available for the reversal date', 'ACCOUNTING_PERIOD_REQUIRED');
    const reversal = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM AccountingPeriod WHERE id = ${period.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM JournalEntry WHERE id = ${id} FOR UPDATE`;
      const current = await tx.journalEntry.findUnique({ where: { id }, include: { lines: true } });
      if (!current || current.status !== JournalEntryStatus.POSTED) throw Errors.conflict('Original journal is no longer reversible', 'JOURNAL_NOT_POSTED');
      const prior = await tx.journalEntry.findFirst({ where: { reversalOfId: id } });
      if (prior) throw Errors.conflict('A reversal already exists for this journal', 'JOURNAL_REVERSAL_EXISTS');
      return tx.journalEntry.create({
        data: {
          reference: `REV-${randomUUID()}`,
          entryDate,
          description: `Reversal of ${current.reference}: ${reason.trim()}`,
          periodId: period.id,
          reversalOfId: id,
          createdById: auth.userId,
          currency: current.currency,
          status: JournalEntryStatus.DRAFT,
          lines: { create: current.lines.map((line) => ({
            accountId: line.accountId,
            debit: line.credit,
            credit: line.debit,
            memo: line.memo,
            storeId: line.storeId,
            sourceType: 'JournalReversal',
            sourceId: id,
          })) },
        },
        include: { lines: true, period: true },
      });
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE_REVERSAL', entityType: 'JournalEntry', entityId: reversal.id,
      before: { journalId: original.id, reference: original.reference, status: original.status },
      after: { reversalId: reversal.id, reference: reversal.reference, status: reversal.status },
      reason,
    });
    return reversal;
  }

  async postJournal(id: string, auth: AuthContext) {
    this.authorize(auth, 'accounting.journal.post');
    const journal = await this.prisma.journalEntry.findUnique({
      where: { id }, include: { lines: true, period: true },
    });
    if (!journal) throw Errors.notFound('Journal entry');
    if (journal.status !== JournalEntryStatus.DRAFT) throw Errors.conflict('Only draft journals may be posted', 'JOURNAL_NOT_DRAFT');
    if (journal.period.status !== AccountingPeriodStatus.OPEN) throw Errors.conflict('The journal period is closed', 'ACCOUNTING_PERIOD_CLOSED');
    try {
      validateBalancedJournal(journal.lines.map((line) => ({
        accountId: line.accountId, debit: line.debit.toString(), credit: line.credit.toString(),
      })));
    } catch (error) {
      if (error instanceof JournalValidationError) throw Errors.validation(error.message);
      throw error;
    }
    const posted = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM AccountingPeriod WHERE id = ${journal.periodId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM JournalEntry WHERE id = ${id} FOR UPDATE`;
      const current = await tx.journalEntry.findUnique({
        where: { id }, include: { lines: true, period: true },
      });
      if (!current || current.status !== JournalEntryStatus.DRAFT) throw Errors.conflict('Journal entry has already changed', 'JOURNAL_NOT_DRAFT');
      if (current.period.status !== AccountingPeriodStatus.OPEN) throw Errors.conflict('The journal period is closed', 'ACCOUNTING_PERIOD_CLOSED');
      if (current.reversalOfId) {
        await tx.$queryRaw`SELECT id FROM JournalEntry WHERE id = ${current.reversalOfId} FOR UPDATE`;
        const original = await tx.journalEntry.findUnique({ where: { id: current.reversalOfId } });
        if (!original || original.status !== JournalEntryStatus.POSTED) throw Errors.conflict('Original journal is not available for reversal', 'JOURNAL_NOT_POSTED');
      }
      try {
        validateBalancedJournal(current.lines.map((line) => ({
          accountId: line.accountId, debit: line.debit.toString(), credit: line.credit.toString(),
        })));
      } catch (error) {
        if (error instanceof JournalValidationError) throw Errors.validation(error.message);
        throw error;
      }
      const postedEntry = await tx.journalEntry.update({
        where: { id }, data: { status: JournalEntryStatus.POSTED, postedAt: new Date(), postedById: auth.userId },
        include: { lines: true, period: true },
      });
      if (current.reversalOfId) {
        await tx.journalEntry.update({ where: { id: current.reversalOfId }, data: { status: JournalEntryStatus.REVERSED } });
      }
      return postedEntry;
    });
    await this.audit.recordAuth(auth, {
      action: 'POST', entityType: 'JournalEntry', entityId: id,
      before: { status: journal.status }, after: { status: posted.status, postedAt: posted.postedAt },
    });
    return posted;
  }

  async listPostingRules(auth: AuthContext) {
    this.authorize(auth, 'accounting.view');
    return this.prisma.postingRule.findMany({
      orderBy: [{ eventType: 'asc' }, { version: 'desc' }],
      include: { lines: { include: { account: { select: { id: true, code: true, name: true, isActive: true } } } } },
    });
  }

  async createPostingRule(dto: import('./dto/accounting.dto').CreatePostingRuleDto, auth: AuthContext) {
    this.authorize(auth, 'accounting.configure');
    const from = new Date(`${dto.effectiveFrom}T00:00:00.000Z`);
    const to = dto.effectiveTo ? new Date(`${dto.effectiveTo}T00:00:00.000Z`) : null;
    if (Number.isNaN(from.getTime()) || from.toISOString().slice(0, 10) !== dto.effectiveFrom ||
        (to && (Number.isNaN(to.getTime()) || to.toISOString().slice(0, 10) !== dto.effectiveTo || to < from))) {
      throw Errors.validation('Posting-rule effective dates are invalid');
    }
    const accounts = await this.prisma.account.findMany({
      where: { id: { in: dto.lines.map((line) => line.accountId) }, isActive: true }, select: { id: true },
    });
    if (accounts.length !== new Set(dto.lines.map((line) => line.accountId)).size) {
      throw Errors.validation('Every posting-rule line must reference an active account');
    }
    const version = (await this.prisma.postingRule.aggregate({
      where: { eventType: dto.eventType }, _max: { version: true },
    }))._max.version ?? 0;
    const rule = await this.prisma.postingRule.create({
      data: {
        eventType: dto.eventType,
        version: version + 1,
        effectiveFrom: from,
        effectiveTo: to,
        entryDateField: dto.entryDateField,
        createdById: auth.userId,
        status: PostingRuleStatus.DRAFT,
        lines: { create: dto.lines.map((line) => ({
          accountId: line.accountId, amountField: line.amountField, side: line.side, memo: line.memo ?? null,
        })) },
      },
      include: { lines: true },
    });
    await this.audit.recordAuth(auth, {
      action: 'CREATE', entityType: 'PostingRule', entityId: rule.id,
      after: { eventType: rule.eventType, version: rule.version, status: rule.status },
    });
    return rule;
  }

  async activatePostingRule(id: string, auth: AuthContext) {
    this.authorize(auth, 'accounting.configure');
    const rule = await this.prisma.postingRule.findUnique({
      where: { id }, include: { lines: { include: { account: true } } },
    });
    if (!rule) throw Errors.notFound('Posting rule');
    if (rule.status !== PostingRuleStatus.DRAFT) throw Errors.conflict('Only draft posting rules can be activated', 'POSTING_RULE_NOT_DRAFT');
    if (rule.lines.length < 2 || rule.lines.some((line) => !line.account.isActive)) {
      throw Errors.validation('An active posting rule requires at least two lines with active accounts');
    }
    const updated = await this.prisma.postingRule.update({
      where: { id }, data: { status: PostingRuleStatus.ACTIVE, approvedById: auth.userId, approvedAt: new Date() },
      include: { lines: { include: { account: { select: { id: true, code: true, name: true } } } } },
    });
    await this.audit.recordAuth(auth, {
      action: 'APPROVE', entityType: 'PostingRule', entityId: id,
      before: { status: rule.status }, after: { status: updated.status, version: updated.version },
    });
    return updated;
  }

  async processEvent(id: string, auth: AuthContext) {
    this.authorize(auth, 'accounting.journal.post');
    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM AccountingEvent WHERE id = ${id} FOR UPDATE`;
      const event = await tx.accountingEvent.findUnique({ where: { id } });
      if (!event) throw Errors.notFound('Accounting event');
      if (event.status === 'POSTED') {
        return { kind: 'already' as const, value: await tx.journalEntry.findUnique({ where: { eventId: event.id }, include: { lines: true, period: true } }) };
      }
      const rules = await tx.postingRule.findMany({
        where: { eventType: event.eventType, status: PostingRuleStatus.ACTIVE },
        orderBy: { version: 'desc' },
        include: { lines: { include: { account: true } } },
      });
      const eligible = rules.map((candidate) => ({
        rule: candidate,
        rawDate: valueAtPayloadPath(event.payload, candidate.entryDateField),
      })).find(({ rule: candidate, rawDate }) => {
        const effectiveDate = parseAccountingDate(rawDate);
        return !!effectiveDate && candidate.effectiveFrom <= effectiveDate && (!candidate.effectiveTo || candidate.effectiveTo >= effectiveDate);
      });
      if (!eligible) {
        await tx.accountingEvent.update({ where: { id }, data: { status: 'PENDING_MAPPING', lastError: null } });
        return { kind: 'pending' as const, value: { status: 'PENDING_MAPPING' as const, eventId: id } };
      }
      const rule = eligible.rule;
      const rawDate = eligible.rawDate;

      const journalLines: Array<{ accountId: string; debit: string; credit: string; memo: string | null }> = [];
      for (const line of rule.lines) {
        if (!line.account.isActive) {
          await tx.accountingEvent.update({ where: { id }, data: { status: 'FAILED', attempts: { increment: 1 }, lastError: `Account ${line.account.code} is inactive` } });
          return { kind: 'failed' as const, value: { status: 'FAILED' as const, eventId: id, reason: `Account ${line.account.code} is inactive` } };
        }
        const amount = valueAtPayloadPath(event.payload, line.amountField);
        if (typeof amount !== 'string' || !/^\d+(\.\d{1,2})?$/.test(amount)) {
          const reason = `Payload field ${line.amountField} is missing or not a decimal string`;
          await tx.accountingEvent.update({ where: { id }, data: { status: 'FAILED', attempts: { increment: 1 }, lastError: reason } });
          return { kind: 'failed' as const, value: { status: 'FAILED' as const, eventId: id, reason } };
        }
        if (compare(amount, '0') === 0) continue;
        if (line.side === JournalSide.DEBIT) journalLines.push({ accountId: line.accountId, debit: amount, credit: '0', memo: line.memo });
        else journalLines.push({ accountId: line.accountId, debit: '0', credit: amount, memo: line.memo });
      }
      let validated;
      try {
        validated = validateBalancedJournal(journalLines);
      } catch (error) {
        if (!(error instanceof JournalValidationError)) throw error;
        await tx.accountingEvent.update({ where: { id }, data: { status: 'FAILED', attempts: { increment: 1 }, lastError: error.message } });
        return { kind: 'failed' as const, value: { status: 'FAILED' as const, eventId: id, reason: error.message } };
      }
      const parsedEntryDate = parseAccountingDate(rawDate);
      if (!parsedEntryDate) {
        const reason = `Payload date field ${rule.entryDateField} is missing or invalid`;
        await tx.accountingEvent.update({ where: { id }, data: { status: 'FAILED', attempts: { increment: 1 }, lastError: reason } });
        return { kind: 'failed' as const, value: { status: 'FAILED' as const, eventId: id, reason } };
      }
      const entryDate = parsedEntryDate;
      const period = await tx.accountingPeriod.findFirst({
        where: { status: AccountingPeriodStatus.OPEN, startDate: { lte: entryDate }, endDate: { gte: entryDate } },
      });
      if (!period) {
        const reason = 'No open accounting period covers the event date';
        await tx.accountingEvent.update({ where: { id }, data: { status: 'FAILED', attempts: { increment: 1 }, lastError: reason } });
        return { kind: 'failed' as const, value: { status: 'FAILED' as const, eventId: id, reason } };
      }
      await tx.$queryRaw`SELECT id FROM AccountingPeriod WHERE id = ${period.id} FOR UPDATE`;
      const currentPeriod = await tx.accountingPeriod.findUnique({ where: { id: period.id } });
      if (!currentPeriod || currentPeriod.status !== AccountingPeriodStatus.OPEN) {
        const reason = 'Accounting period closed while event was being processed';
        await tx.accountingEvent.update({ where: { id }, data: { status: 'FAILED', attempts: { increment: 1 }, lastError: reason } });
        return { kind: 'failed' as const, value: { status: 'FAILED' as const, eventId: id, reason } };
      }
      const journal = await tx.journalEntry.create({
        data: {
          reference: `AUTO-${event.id}`,
          entryDate,
          description: `Automatic posting: ${event.eventType}`,
          periodId: period.id,
          eventId: event.id,
          createdById: auth.userId,
          postedById: auth.userId,
          postedAt: new Date(),
          currency: 'BDT',
          status: JournalEntryStatus.POSTED,
          lines: { create: validated.lines.map((line) => ({
            accountId: line.accountId, debit: new Prisma.Decimal(line.debit), credit: new Prisma.Decimal(line.credit), memo: line.memo ?? null,
            sourceType: event.sourceType, sourceId: event.sourceId,
          })) },
        },
        include: { lines: true, period: true },
      });
      await tx.accountingEvent.update({ where: { id }, data: { status: 'POSTED', processedAt: new Date(), attempts: { increment: 1 }, lastError: null } });
      return { kind: 'posted' as const, value: journal, totalDebits: validated.totalDebits, totalCredits: validated.totalCredits, eventType: event.eventType };
    });
    if (outcome.kind === 'posted') {
      await this.audit.recordAuth(auth, {
        action: 'POST', entityType: 'JournalEntry', entityId: outcome.value.id,
        after: { eventId: id, eventType: outcome.eventType, totalDebits: outcome.totalDebits, totalCredits: outcome.totalCredits },
      });
    }
    return outcome.value;
  }

  /** Persist an idempotent pending accounting event inside the originating domain transaction. */
  async recordEvent(
    tx: Prisma.TransactionClient,
    input: { eventKey: string; eventType: string; sourceType: string; sourceId: string; payload: Prisma.InputJsonValue },
  ) {
    return tx.accountingEvent.upsert({
      where: { eventKey: input.eventKey },
      create: {
        eventKey: input.eventKey, eventType: input.eventType,
        sourceType: input.sourceType, sourceId: input.sourceId,
        payload: input.payload, status: 'PENDING_MAPPING',
      },
      update: {},
    });
  }
}
