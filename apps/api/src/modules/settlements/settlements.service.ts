import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CourierSettlementStatus, Prisma, SettlementMatchStatus, SettlementState } from '@prisma/client';
import { normalizeInvoiceReference } from '@tasnim/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessException, Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { SteadfastProvider } from '../couriers/steadfast.provider';
import { money } from '../../common/money/money';
import { add, round, subtract } from '../../common/money/decimal-string';
import { orderBy, pageArgs, paginate } from '../../common/dto/pagination.dto';
import { summarizeActiveAllocations } from './allocation-summary';
import { AccountingService } from '../accounting/accounting.service';
import type { AuthContext } from '../../common/auth/auth.types';
import type {
  ConfirmSettlementDto,
  CorrectSettlementDto,
  FetchSettlementDto,
  SettlementQueryDto,
} from './dto/settlement.dto';

const SETTLEMENT_INCLUDE = {
  provider: { select: { id: true, code: true, name: true } },
  snapshots: { orderBy: { version: 'desc' as const }, select: { id: true, version: true, fetchedAt: true, checksum: true } },
  lines: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      order: { select: { id: true, orderNumber: true, customerName: true, status: true, totalAmount: true } },
      allocations: { orderBy: { confirmedAt: 'desc' as const }, select: { id: true, isActive: true, confirmedAt: true, supersededAt: true } },
    },
  },
  corrections: { orderBy: { correctedAt: 'desc' as const } },
} satisfies Prisma.CourierSettlementInclude;

interface NormalizedLine {
  providerLineKey: string;
  invoice: string | null;
  consignmentId: string | null;
  trackingCode: string | null;
  collected: string;
  deliveryCharge: string;
  returnCharge: string;
  otherDeduction: string;
  netPayable: string;
  raw: Prisma.InputJsonValue;
}

interface NormalizedPayment {
  settlementDate: Date | null;
  statusLabel: string | null;
  lines: NormalizedLine[];
  paymentTotals: {
    collected: string;
    delivery: string;
    returnCharge: string;
    other: string;
    net: string;
  } | null;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const object = value as Record<string, unknown>;
  const keys = Object.keys(object).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(object[key])}`).join(',')}}`;
}

function checksum(value: unknown): string {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function numberFrom(source: Record<string, unknown> | null, keys: string[]): string | null {
  if (!source) return null;
  for (const key of keys) {
    const value = source[key];
    if (value === null || value === undefined || value === '') continue;
    const numeric = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
    if (Number.isFinite(numeric)) return round(numeric, 2);
  }
  return null;
}

function stringFrom(source: Record<string, unknown> | null, keys: string[]): string | null {
  if (!source) return null;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return null;
}

function dateFrom(source: Record<string, unknown> | null, keys: string[]): Date | null {
  if (!source) return null;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return date;
    }
    if (typeof value === 'number') {
      const date = new Date(value < 1e12 ? value * 1000 : value);
      if (!Number.isNaN(date.getTime())) return date;
    }
  }
  return null;
}

/**
 * Normalizes a Steadfast payment payload defensively. Field names for settled
 * parcel lines are not documented publicly, so every plausible spelling is
 * accepted and the untouched payload is stored as an immutable snapshot.
 */
export function normalizePaymentPayload(paymentId: string, payload: unknown): NormalizedPayment {
  const root = asRecord(payload) ?? {};
  const data = asRecord(root.data) ?? root;
  const payment = asRecord(data.payment) ?? asRecord(root.payment) ?? data;

  const lineArrays: unknown[] = [
    data.orders,
    data.parcels,
    data.consignments,
    data.items,
    data.bills,
    root.orders,
    root.parcels,
    root.items,
    Array.isArray(root.data) ? root.data : undefined,
  ].filter((candidate) => Array.isArray(candidate)) as unknown[];

  const rawLines = (lineArrays[0] as unknown[] | undefined) ?? [];
  const lines: NormalizedLine[] = rawLines.map((rawLine, index) => {
    const line = asRecord(rawLine) ?? {};
    const nested = asRecord(line.order) ?? asRecord(line.consignment) ?? asRecord(line.parcel) ?? {};
    const sources = [line, nested];

    const pick = (keys: string[]) => {
      for (const source of sources) {
        const value = numberFrom(source, keys);
        if (value !== null) return value;
      }
      return null;
    };
    const pickString = (keys: string[]) => {
      for (const source of sources) {
        const value = stringFrom(source, keys);
        if (value !== null) return value;
      }
      return null;
    };

    const invoice = pickString(['invoice', 'invoice_ref', 'invoice_no', 'invoice_number', 'order_number']);
    const consignmentId = pickString(['consignment_id', 'consignmentId', 'cid']);
    const trackingCode = pickString(['tracking_code', 'trackingCode', 'tracking']);
    const collected = pick([
      'collected_amount',
      'collected',
      'cod_amount',
      'cod',
      'cash_collected',
      'amount',
    ]) ?? '0';
    const deliveryCharge = pick([
      'delivery_charge',
      'delivery_charges',
      'delivery_cost',
      'delivery_fee',
      'charge',
      'charges',
    ]) ?? '0';
    const returnCharge = pick(['return_charge', 'return_charges', 'return_cost', 'return_fee']) ?? '0';
    const otherDeduction = pick(['other_deduction', 'other_deductions', 'other_charge', 'adjustment', 'deduction']) ?? '0';
    const netPayable =
      pick(['net_payable', 'net_amount', 'payable', 'payout', 'net', 'total']) ??
      round(subtract(subtract(subtract(collected, deliveryCharge), returnCharge), otherDeduction), 2);

    const key =
      (invoice ? `invoice:${normalizeInvoiceReference(invoice)}` : null) ??
      (consignmentId ? `consignment:${consignmentId}` : null) ??
      (trackingCode ? `tracking:${trackingCode}` : null) ??
      `line:${index}`;

    return {
      providerLineKey: key,
      invoice,
      consignmentId,
      trackingCode,
      collected,
      deliveryCharge,
      returnCharge,
      otherDeduction,
      netPayable,
      raw: rawLine as Prisma.InputJsonValue,
    };
  });

  const paymentCollected = numberFrom(payment, ['amount', 'collected_amount', 'total_collected', 'cod_total']);
  const paymentCharges = numberFrom(payment, ['charges', 'total_charges', 'delivery_charge']);
  const paymentTotal = numberFrom(payment, ['total', 'net_payable', 'net_amount', 'payout']);
  const paymentReturn = numberFrom(payment, ['return_charge', 'return_charges']);
  const paymentOther = numberFrom(payment, ['other_deduction', 'other_deductions', 'adjustment']);

  const paymentTotals =
    paymentCollected || paymentCharges || paymentTotal
      ? {
          collected: paymentCollected ?? '0',
          delivery: paymentCharges ?? '0',
          returnCharge: paymentReturn ?? '0',
          other: paymentOther ?? '0',
          net: paymentTotal ?? '0',
        }
      : null;

  if (lines.length === 0 && paymentTotals) {
    lines.push({
      providerLineKey: `payment:${paymentId}`,
      invoice: null,
      consignmentId: null,
      trackingCode: null,
      collected: paymentTotals.collected,
      deliveryCharge: paymentTotals.delivery,
      returnCharge: paymentTotals.returnCharge,
      otherDeduction: paymentTotals.other,
      netPayable: paymentTotals.net,
      raw: payload as Prisma.InputJsonValue,
    });
  }

  return {
    settlementDate: dateFrom(payment, ['paid_at', 'payment_date', 'settled_at', 'created_at', 'ready_at']) ?? null,
    statusLabel: stringFrom(payment, ['status_label', 'status', 'payment_status']),
    lines,
    paymentTotals,
  };
}

@Injectable()
export class SettlementsService {
  private readonly logger = new Logger(SettlementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly provider: SteadfastProvider,
    private readonly audit: AuditService,
    private readonly accounting: AccountingService,
  ) {}

  async list(query: SettlementQueryDto, auth: AuthContext) {
    if (!auth.businessWide && !auth.permissions.includes('settlement.view')) {
      throw Errors.forbidden('Settlement access is restricted');
    }
    const where: Prisma.CourierSettlementWhereInput = {
      ...(query.status ? { status: query.status } : {}),
    };
    if (query.search) {
      where.OR = [{ reference: { contains: query.search } }, { paymentId: { contains: query.search } }];
    }
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.courierSettlement.findMany({
        where,
        include: {
          provider: { select: { code: true, name: true } },
          _count: { select: { lines: true, allocations: true } },
        },
        orderBy: orderBy(query.sortBy, query.sortDir, ['createdAt', 'settlementDate', 'status'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.courierSettlement.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async detail(id: string, auth: AuthContext) {
    if (!auth.businessWide && !auth.permissions.includes('settlement.view')) {
      throw Errors.forbidden('Settlement access is restricted');
    }
    const settlement = await this.prisma.courierSettlement.findUnique({
      where: { id },
      include: SETTLEMENT_INCLUDE,
    });
    if (!settlement) throw Errors.notFound('Settlement');
    return settlement;
  }

  private async providerId(code = 'steadfast') {
    const provider = await this.prisma.courierProvider.findUnique({ where: { code } });
    if (provider) return provider.id;
    const created = await this.prisma.courierProvider.create({
      data: { code, name: code === 'steadfast' ? 'Steadfast Courier' : code, isActive: true },
    });
    return created.id;
  }

  private async matchOrderId(input: { invoice: string | null; consignmentId: string | null; trackingCode: string | null }) {
    if (input.consignmentId || input.trackingCode) {
      const booking = await this.prisma.courierBooking.findFirst({
        where: {
          OR: [
            ...(input.consignmentId ? [{ consignmentId: input.consignmentId }] : []),
            ...(input.trackingCode ? [{ trackingCode: input.trackingCode }] : []),
          ],
        },
        select: { orderId: true },
      });
      if (booking) return { orderId: booking.orderId, status: 'MATCHED' as SettlementMatchStatus, reason: 'Matched by consignment/tracking code' };
    }
    if (input.invoice) {
      const normalized = normalizeInvoiceReference(input.invoice);
      const byNumber = await this.prisma.order.findFirst({
        where: { orderNumber: normalized },
        select: { id: true },
      });
      if (byNumber) return { orderId: byNumber.id, status: 'MATCHED' as SettlementMatchStatus, reason: 'Matched by invoice reference' };
      const booking = await this.prisma.courierBooking.findFirst({
        where: { invoiceRef: normalized },
        select: { orderId: true },
      });
      if (booking) return { orderId: booking.orderId, status: 'MATCHED' as SettlementMatchStatus, reason: 'Matched by courier booking invoice' };
    }
    return { orderId: null, status: 'UNMATCHED' as SettlementMatchStatus, reason: 'No order found for this line' };
  }

  async fetch(dto: FetchSettlementDto, auth: AuthContext) {
    if (!auth.businessWide && !auth.permissions.includes('settlement.fetch')) {
      throw Errors.forbidden('Settlement fetch is restricted');
    }
    const paymentId = dto.paymentId.trim();
    if (!paymentId) throw Errors.validation('Payment ID is required');
    const providerId = await this.providerId(dto.providerCode ?? 'steadfast');

    const { payload, raw } = await this.provider.getPayment(paymentId);
    const normalized = normalizePaymentPayload(paymentId, payload);
    const snapshotChecksum = checksum(raw);

    const existing = await this.prisma.courierSettlement.findUnique({
      where: { providerId_paymentId: { providerId, paymentId } },
      include: { snapshots: { orderBy: { version: 'desc' }, take: 1 } },
    });

    if (existing && ['CONFIRMED', 'CORRECTED', 'PARTIALLY_MATCHED'].includes(existing.status)) {
      if (existing.snapshots[0]?.checksum === snapshotChecksum) {
        return { changed: false, snapshotVersion: existing.snapshots[0].version, settlement: await this.detail(existing.id, auth) };
      }
      throw Errors.conflict(
        'This settlement is already confirmed. Use the corrections workflow to adjust it.',
        'SETTLEMENT_LOCKED',
      );
    }

    const settlement =
      existing ??
      (await this.prisma.courierSettlement.create({
        data: {
          reference: `SET-${paymentId}`.slice(0, 40),
          providerId,
          paymentId,
          status: 'DRAFT',
          createdById: auth.userId,
        },
      }));

    const totals = normalized.lines.reduce(
      (acc, line) => ({
        collected: add(acc.collected, line.collected),
        delivery: add(acc.delivery, line.deliveryCharge),
        returnCharge: add(acc.returnCharge, line.returnCharge),
        other: add(acc.other, line.otherDeduction),
        net: add(acc.net, line.netPayable),
      }),
      { collected: '0', delivery: '0', returnCharge: '0', other: '0', net: '0' },
    );

    let matched = 0;
    let unmatched = 0;
    const conflicts = 0;
    const lineData: Array<{
      line: NormalizedLine;
      orderId: string | null;
      status: SettlementMatchStatus;
      reason: string;
    }> = [];
    for (const line of normalized.lines) {
      const match = await this.matchOrderId(line);
      lineData.push({ line, ...match });
      if (match.status === 'MATCHED') matched += 1;
      else unmatched += 1;
    }

    await this.prisma.$transaction(async (tx) => {
      const latest = await tx.courierSettlementSnapshot.findFirst({
        where: { settlementId: settlement.id },
        orderBy: { version: 'desc' },
      });
      const version = (latest?.version ?? 0) + 1;
      const snapshot = await tx.courierSettlementSnapshot.create({
        data: {
          settlementId: settlement.id,
          version,
          rawResponse: raw as Prisma.InputJsonValue,
          checksum: snapshotChecksum,
          fetchedById: auth.userId,
        },
      });

      const keepKeys = lineData.map((entry) => entry.line.providerLineKey);
      await tx.courierSettlementLine.deleteMany({
        where: {
          settlementId: settlement.id,
          providerLineKey: { notIn: keepKeys },
          allocations: { none: {} },
        },
      });

      for (const entry of lineData) {
        const data = {
          snapshotId: snapshot.id,
          courierInvoiceRef: entry.line.invoice,
          consignmentId: entry.line.consignmentId,
          orderId: entry.orderId,
          matchStatus: entry.status,
          matchReason: entry.reason,
          collectedAmount: money(entry.line.collected),
          deliveryCharge: money(entry.line.deliveryCharge),
          returnCharge: money(entry.line.returnCharge),
          otherDeduction: money(entry.line.otherDeduction),
          netPayable: money(entry.line.netPayable),
          raw: entry.line.raw,
        };
        await tx.courierSettlementLine.upsert({
          where: {
            settlementId_providerLineKey: {
              settlementId: settlement.id,
              providerLineKey: entry.line.providerLineKey,
            },
          },
          create: {
            settlementId: settlement.id,
            providerLineKey: entry.line.providerLineKey,
            ...data,
          },
          update: data,
        });
      }

      await tx.courierSettlement.update({
        where: { id: settlement.id },
        data: {
          status: matched > 0 && unmatched === 0 ? 'PREVIEWED' : 'DRAFT',
          settlementDate: normalized.settlementDate,
          collectedTotal: money(totals.collected),
          courierChargeTotal: money(totals.delivery),
          returnChargeTotal: money(totals.returnCharge),
          otherDeductionTotal: money(totals.other),
          netPayableTotal: money(totals.net),
          matchedLineCount: matched,
          unmatchedLineCount: unmatched,
          conflictLineCount: conflicts,
          fetchedAt: new Date(),
          metadata: {
            statusLabel: normalized.statusLabel,
            paymentTotals: normalized.paymentTotals
              ? {
                  collected: normalized.paymentTotals.collected.toString(),
                  delivery: normalized.paymentTotals.delivery.toString(),
                  returnCharge: normalized.paymentTotals.returnCharge.toString(),
                  other: normalized.paymentTotals.other.toString(),
                  net: normalized.paymentTotals.net.toString(),
                }
              : null,
          } as Prisma.InputJsonValue,
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'FETCH',
      entityType: 'CourierSettlement',
      entityId: settlement.id,
      after: { paymentId, matched, unmatched, net: totals.net },
    });

    return { changed: true, snapshotVersion: (existing?.snapshots[0]?.version ?? 0) + 1, settlement: await this.detail(settlement.id, auth) };
  }

  async confirm(id: string, dto: ConfirmSettlementDto, auth: AuthContext) {
    if (!auth.businessWide && !auth.permissions.includes('settlement.confirm')) {
      throw Errors.forbidden('Settlement confirmation is restricted');
    }
    const settlement = await this.prisma.courierSettlement.findUnique({
      where: { id },
      include: { lines: true },
    });
    if (!settlement) throw Errors.notFound('Settlement');
    if (!['DRAFT', 'PREVIEWED'].includes(settlement.status)) {
      throw Errors.conflict('Only draft settlements can be confirmed', 'INVALID_SETTLEMENT_STATE');
    }
    const unmatched = settlement.lines.filter((line) => line.matchStatus !== 'MATCHED' && line.matchStatus !== 'IGNORED');
    if (unmatched.length > 0 && !dto.allowUnmatched) {
      throw Errors.conflict(
        `${unmatched.length} settlement line(s) are not matched to an order. Resolve them or confirm with allowUnmatched.`,
        'SETTLEMENT_UNMATCHED_LINES',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      for (const line of settlement.lines) {
        if (line.matchStatus !== 'MATCHED' || !line.orderId) continue;
        await this.allocateLine(tx, {
          settlementId: id,
          line,
          orderId: line.orderId,
          paymentId: settlement.paymentId,
          settlementDate: settlement.settlementDate,
          confirmedById: auth.userId,
        });
      }
      await this.accounting.recordEvent(tx, {
        eventKey: `courier-settlement-confirmed:${id}`,
        eventType: 'COURIER_SETTLEMENT_CONFIRMED',
        sourceType: 'CourierSettlement',
        sourceId: id,
        payload: {
          paymentId: settlement.paymentId,
          confirmedAt: new Date().toISOString(),
          settlementDate: settlement.settlementDate?.toISOString() ?? null,
          totals: {
            collected: settlement.collectedTotal.toString(),
            courierCharges: settlement.courierChargeTotal.toString(),
            returnCharges: settlement.returnChargeTotal.toString(),
            otherDeductions: settlement.otherDeductionTotal.toString(),
            netPayable: settlement.netPayableTotal.toString(),
          },
          lines: settlement.lines.map((line) => ({
            id: line.id, orderId: line.orderId, matchStatus: line.matchStatus,
            collected: line.collectedAmount.toString(), deliveryCharge: line.deliveryCharge.toString(),
            returnCharge: line.returnCharge.toString(), otherDeduction: line.otherDeduction.toString(),
            netPayable: line.netPayable.toString(),
          })),
          fieldSemanticsVerified: false,
        } as unknown as Prisma.InputJsonValue,
      });
      await tx.courierSettlement.update({
        where: { id },
        data: {
          status: unmatched.length > 0 ? 'PARTIALLY_MATCHED' : 'CONFIRMED',
          confirmedAt: new Date(),
          confirmedById: auth.userId,
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'CONFIRM',
      entityType: 'CourierSettlement',
      entityId: id,
      after: { paymentId: settlement.paymentId, unmatched: unmatched.length, net: settlement.netPayableTotal.toString() },
    });
    return this.detail(id, auth);
  }

  private async refreshOrderSummary(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
    const active = await tx.courierSettlementAllocation.findMany({
      where: { orderId, isActive: true },
      orderBy: { confirmedAt: 'desc' },
      select: {
        settlementId: true,
        paymentId: true,
        collectedAmount: true,
        deliveryCharge: true,
        returnCharge: true,
        otherDeduction: true,
        netPayable: true,
        settlementDate: true,
      },
    });
    const summary = summarizeActiveAllocations(active.map((allocation) => ({
      settlementId: allocation.settlementId,
      paymentId: allocation.paymentId,
      collectedAmount: allocation.collectedAmount.toString(),
      deliveryCharge: allocation.deliveryCharge.toString(),
      returnCharge: allocation.returnCharge.toString(),
      otherDeduction: allocation.otherDeduction.toString(),
      netPayable: allocation.netPayable.toString(),
      settlementDate: allocation.settlementDate,
    })));
    const isSettled = active.length > 0;
    await tx.order.update({
      where: { id: orderId },
      data: {
        // These legacy columns are only a derived summary. A singular Payment ID
        // or batch is emitted only when the active allocation set is singular.
        courierPaymentId: summary.paymentId,
        courierCollectedAmount: isSettled ? money(summary.collected) : null,
        courierTotalCharge: isSettled ? money(add(summary.deliveryCharge, summary.returnCharge, summary.otherDeduction)) : null,
        courierReturnCharge: isSettled ? money(summary.returnCharge) : null,
        courierOtherDeductions: isSettled ? money(summary.otherDeduction) : null,
        courierNetPayable: isSettled ? money(summary.netPayable) : null,
        courierSettlementDate: summary.settlementDate,
        courierSettlementStatus: isSettled ? SettlementState.SETTLED : SettlementState.UNSETTLED,
        courierSettlementUpdatedAt: new Date(),
        courierSettlementBatchId: summary.settlementId,
      },
    });
  }

  private async allocateLine(
    tx: Prisma.TransactionClient,
    input: {
      settlementId: string;
      line: { id: string; collectedAmount: Prisma.Decimal; deliveryCharge: Prisma.Decimal; returnCharge: Prisma.Decimal; otherDeduction: Prisma.Decimal; netPayable: Prisma.Decimal };
      orderId: string;
      paymentId: string;
      settlementDate: Date | null;
      confirmedById: string;
    },
  ) {
    // Serialize summaries for the order before reading active allocations, then
    // serialize allocation changes for the provider line itself.
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${input.orderId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM CourierSettlementLine WHERE id = ${input.line.id} FOR UPDATE`;
    const activeOnLine = await tx.courierSettlementAllocation.findFirst({
      where: { lineId: input.line.id, isActive: true },
    });
    if (activeOnLine) {
      throw Errors.conflict('This provider line already has an active allocation', 'SETTLEMENT_LINE_ALREADY_ALLOCATED');
    }
    await tx.courierSettlementAllocation.create({
      data: {
        settlementId: input.settlementId,
        lineId: input.line.id,
        orderId: input.orderId,
        paymentId: input.paymentId,
        collectedAmount: input.line.collectedAmount,
        deliveryCharge: input.line.deliveryCharge,
        returnCharge: input.line.returnCharge,
        otherDeduction: input.line.otherDeduction,
        netPayable: input.line.netPayable,
        settlementDate: input.settlementDate,
        isActive: true,
        confirmedById: input.confirmedById,
        confirmedAt: new Date(),
      },
    });
    await this.refreshOrderSummary(tx, input.orderId);
  }

  async correct(id: string, dto: CorrectSettlementDto, auth: AuthContext) {
    if (!auth.businessWide && !auth.permissions.includes('settlement.correct')) {
      throw Errors.forbidden('Settlement correction is restricted');
    }
    const settlement = await this.prisma.courierSettlement.findUnique({
      where: { id },
      include: { lines: { include: { allocations: { where: { isActive: true } } } } },
    });
    if (!settlement) throw Errors.notFound('Settlement');
    if (!['CONFIRMED', 'CORRECTED', 'PARTIALLY_MATCHED'].includes(settlement.status)) {
      throw Errors.conflict('Only confirmed settlements can be corrected', 'INVALID_SETTLEMENT_STATE');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const change of dto.lines) {
        const line = settlement.lines.find((entry) => entry.id === change.lineId);
        if (!line) throw Errors.validation('Settlement line not found in this settlement');
        const before = {
          orderId: line.orderId,
          matchStatus: line.matchStatus,
          collectedAmount: line.collectedAmount.toString(),
          deliveryCharge: line.deliveryCharge.toString(),
          returnCharge: line.returnCharge.toString(),
          otherDeduction: line.otherDeduction.toString(),
          netPayable: line.netPayable.toString(),
        };
        const orderId = change.orderId ?? line.orderId;
        const matchStatus = change.matchStatus ?? (orderId ? 'MATCHED' : line.matchStatus);
        const collected = change.collectedAmount ? money(change.collectedAmount) : line.collectedAmount;
        const delivery = change.deliveryCharge ? money(change.deliveryCharge) : line.deliveryCharge;
        const returnCharge = change.returnCharge ? money(change.returnCharge) : line.returnCharge;
        const other = change.otherDeduction ? money(change.otherDeduction) : line.otherDeduction;
        const net = change.netPayable
          ? money(change.netPayable)
          : money(subtract(subtract(subtract(collected.toString(), delivery.toString()), returnCharge.toString()), other.toString()));

        await tx.courierSettlementLine.update({
          where: { id: line.id },
          data: {
            orderId,
            matchStatus,
            matchReason: change.matchReason ?? line.matchReason,
            collectedAmount: collected,
            deliveryCharge: delivery,
            returnCharge,
            otherDeduction: other,
            netPayable: net,
          },
        });

        const activeAllocation = line.allocations.find((allocation) => allocation.isActive);
        if (activeAllocation) {
          await tx.courierSettlementAllocation.update({
            where: { id: activeAllocation.id },
            data: { isActive: false, supersededAt: new Date() },
          });
          await this.refreshOrderSummary(tx, activeAllocation.orderId);
        }

        if (matchStatus === 'MATCHED' && orderId) {
          await this.allocateLine(tx, {
            settlementId: id,
            line: {
              id: line.id,
              collectedAmount: collected,
              deliveryCharge: delivery,
              returnCharge,
              otherDeduction: other,
              netPayable: net,
            },
            orderId,
            paymentId: settlement.paymentId,
            settlementDate: settlement.settlementDate,
            confirmedById: auth.userId,
          });
        }

        const correction = await tx.courierSettlementCorrection.create({
          data: {
            settlementId: id,
            orderId: orderId ?? null,
            reason: dto.reason,
            beforeValues: before as unknown as Prisma.InputJsonValue,
            afterValues: {
              orderId,
              matchStatus,
              collectedAmount: collected.toString(),
              deliveryCharge: delivery.toString(),
              returnCharge: returnCharge.toString(),
              otherDeduction: other.toString(),
              netPayable: net.toString(),
            } as unknown as Prisma.InputJsonValue,
            correctedById: auth.userId,
          },
        });
        await this.accounting.recordEvent(tx, {
          eventKey: `courier-settlement-correction:${correction.id}`,
          eventType: 'COURIER_SETTLEMENT_CORRECTED',
          sourceType: 'CourierSettlementCorrection',
          sourceId: correction.id,
          payload: {
            settlementId: id,
            orderId: orderId ?? null,
            correctedAt: correction.correctedAt.toISOString(),
            reason: dto.reason,
            before,
            after: {
              orderId, matchStatus, collectedAmount: collected.toString(),
              deliveryCharge: delivery.toString(), returnCharge: returnCharge.toString(),
              otherDeduction: other.toString(), netPayable: net.toString(),
            },
          } as unknown as Prisma.InputJsonValue,
        });
      }

      const lines = await tx.courierSettlementLine.findMany({ where: { settlementId: id } });
      const totals = lines.reduce(
        (acc, line) => ({
          collected: add(acc.collected, line.collectedAmount.toString()),
          delivery: add(acc.delivery, line.deliveryCharge.toString()),
          returnCharge: add(acc.returnCharge, line.returnCharge.toString()),
          other: add(acc.other, line.otherDeduction.toString()),
          net: add(acc.net, line.netPayable.toString()),
        }),
        { collected: '0', delivery: '0', returnCharge: '0', other: '0', net: '0' },
      );
      await tx.courierSettlement.update({
        where: { id },
        data: {
          status: 'CORRECTED',
          collectedTotal: money(totals.collected),
          courierChargeTotal: money(totals.delivery),
          returnChargeTotal: money(totals.returnCharge),
          otherDeductionTotal: money(totals.other),
          netPayableTotal: money(totals.net),
          matchedLineCount: lines.filter((line) => line.matchStatus === 'MATCHED').length,
          unmatchedLineCount: lines.filter((line) => line.matchStatus === 'UNMATCHED').length,
          conflictLineCount: lines.filter((line) => line.matchStatus === 'CONFLICT').length,
        },
      });
    });

    await this.audit.recordAuth(auth, {
      action: 'CORRECT',
      entityType: 'CourierSettlement',
      entityId: id,
      reason: dto.reason,
      after: { lines: dto.lines },
    });
    return this.detail(id, auth);
  }

  async removeFromSettlement(lineId: string, reason: string, auth: AuthContext) {
    const line = await this.prisma.courierSettlementLine.findUnique({
      where: { id: lineId },
      include: { settlement: true },
    });
    if (!line) throw Errors.notFound('Settlement line');
    return this.correct(
      line.settlementId,
      { reason, lines: [{ lineId, matchStatus: 'IGNORED' }] },
      auth,
    );
  }

  async ordersForSettlement(id: string, auth: AuthContext) {
    const settlement = await this.detail(id, auth);
    return {
      settlementId: settlement.id,
      paymentId: settlement.paymentId,
      lines: settlement.lines.map((line) => ({
        lineId: line.id,
        orderId: line.orderId,
        orderNumber: line.order?.orderNumber ?? null,
        invoice: line.courierInvoiceRef,
        matchStatus: line.matchStatus,
        collectedAmount: line.collectedAmount,
        deliveryCharge: line.deliveryCharge,
        returnCharge: line.returnCharge,
        otherDeduction: line.otherDeduction,
        netPayable: line.netPayable,
        settlementStatus: line.order?.status ?? null,
      })),
    };
  }

  async syncPayments(page: number, auth: AuthContext) {
    if (!auth.businessWide && !auth.permissions.includes('settlement.fetch')) {
      throw Errors.forbidden('Settlement fetch is restricted');
    }
    const providerCode = 'steadfast';
    const { payload, raw } = await this.provider.getPayments(page);
    const root = asRecord(payload);
    const nestedData = root?.data;
    const data = asRecord(nestedData) ?? root;
    const status = data?.status;
    if (status !== undefined && status !== 1 && status !== '1' && status !== true) {
      throw Errors.conflict(stringFrom(data, ['message', 'error']) ?? 'The provider did not return payment records.', 'COURIER_PAYMENT_FAILED');
    }
    const candidate = data?.payments ?? data?.items ?? data?.results ?? data?.records;
    const records = Array.isArray(candidate) ? candidate : Array.isArray(nestedData) ? nestedData : Array.isArray(data) ? data : null;
    if (!records) {
      throw Errors.conflict('The provider response did not contain a recognized payments list. No records were changed.', 'COURIER_PAYMENT_RESPONSE_INVALID');
    }

    const summary = { page, received: records.length, created: 0, alreadyExisting: 0, updated: 0, failed: 0, errors: [] as Array<{ paymentId: string | null; message: string }> };
    for (const record of records) {
      const payment = asRecord(record);
      const paymentId = stringFrom(payment, ['payment_id', 'paymentId', 'id']);
      if (!paymentId) {
        summary.failed += 1;
        summary.errors.push({ paymentId: null, message: 'A payment row did not include a recognized Payment ID.' });
        continue;
      }
      try {
        const providerId = await this.providerId(providerCode);
        const existing = await this.prisma.courierSettlement.findUnique({
          where: { providerId_paymentId: { providerId, paymentId } },
          select: { id: true },
        });
        const fetched = await this.fetch({ paymentId, providerCode }, auth);
        if (!existing) summary.created += 1;
        else if (fetched.changed) summary.updated += 1;
        else summary.alreadyExisting += 1;
      } catch (error) {
        summary.failed += 1;
        summary.errors.push({ paymentId, message: error instanceof BusinessException ? error.message : 'Payment could not be synchronized due to an internal error.' });
      }
    }
    return { ...summary, providerMessage: stringFrom(data, ['message']) ?? null, rawListAvailable: Boolean(raw) };
  }

  async listPayments(page: number, auth: AuthContext) {
    if (!auth.businessWide && !auth.permissions.includes('settlement.fetch')) {
      throw Errors.forbidden('Settlement fetch is restricted');
    }
    const result = await this.provider.getPayments(page);
    return { page, ...result };
  }
}
