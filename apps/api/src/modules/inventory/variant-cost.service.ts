import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { computeWeightedAverage } from '../../common/money/money';

type Tx = Prisma.TransactionClient;

/**
 * Business-wide weighted average cost per variant.
 *
 * - Purchase receipts add quantity at landed unit cost.
 * - Dispatches reduce quantity at the current average (average unchanged).
 * - Accepted returns re-enter at the original sale cost snapshot, preserving
 *   cost evidence rather than silently valuing them at today's average.
 * - Every change appends an immutable ledger entry.
 */
@Injectable()
export class VariantCostService {
  constructor(private readonly prisma: PrismaService) {}

  async getAverageCost(variantId: string, tx?: Tx): Promise<Prisma.Decimal> {
    const client = tx ?? this.prisma;
    const cost = await client.variantCost.findUnique({ where: { variantId } });
    return cost?.averageCost ?? new Prisma.Decimal(0);
  }

  private async lock(variantId: string, tx: Tx) {
    await tx.$executeRaw`
      INSERT IGNORE INTO \`VariantCost\` (\`id\`, \`variantId\`, \`averageCost\`, \`totalQuantity\`, \`totalValue\`, \`createdAt\`, \`updatedAt\`)
      VALUES (UUID(), ${variantId}, 0, 0, 0, NOW(3), NOW(3))
    `;
    const rows = await tx.$queryRaw<Array<{ averageCost: string; totalQuantity: number; totalValue: string }>>`
      SELECT \`averageCost\`, \`totalQuantity\`, \`totalValue\`
      FROM \`VariantCost\` WHERE \`variantId\` = ${variantId} FOR UPDATE
    `;
    return rows[0];
  }

  private async apply(
    tx: Tx,
    params: {
      variantId: string;
      type: string;
      quantityDelta: number;
      unitCost: Prisma.Decimal;
      referenceType: string;
      referenceId: string;
      newQuantity: number;
      newValue: Prisma.Decimal;
      newAverage: Prisma.Decimal;
    },
  ) {
    await tx.variantCost.update({
      where: { variantId: params.variantId },
      data: {
        averageCost: params.newAverage,
        totalQuantity: params.newQuantity,
        totalValue: params.newValue,
      },
    });
    await tx.variantCostLedgerEntry.create({
      data: {
        variantId: params.variantId,
        type: params.type,
        quantityDelta: params.quantityDelta,
        unitCost: params.unitCost,
        valueDelta: params.unitCost.mul(params.quantityDelta),
        resultingAverageCost: params.newAverage,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
      },
    });
  }

  /** Receipt into business-owned sellable inventory. */
  async receive(
    tx: Tx,
    params: {
      variantId: string;
      quantity: number;
      landedUnitCost: Prisma.Decimal;
      referenceType: string;
      referenceId: string;
    },
  ) {
    if (params.quantity <= 0) return;
    const current = await this.lock(params.variantId, tx);
    const computed = computeWeightedAverage({
      existingQuantity: current?.totalQuantity ?? 0,
      existingAverageCost: current?.averageCost ?? '0',
      incomingQuantity: params.quantity,
      incomingUnitCost: params.landedUnitCost,
    });
    await this.apply(tx, {
      variantId: params.variantId,
      type: 'PURCHASE_RECEIPT',
      quantityDelta: params.quantity,
      unitCost: params.landedUnitCost,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      newQuantity: computed.quantity,
      newValue: new Prisma.Decimal(computed.totalValue),
      newAverage: new Prisma.Decimal(computed.averageCost),
    });
  }

  /** Dispatch removes quantity at the current average; average is unchanged. */
  async reduce(tx: Tx, params: { variantId: string; quantity: number; referenceType: string; referenceId: string }) {
    if (params.quantity <= 0) return;
    const current = await this.lock(params.variantId, tx);
    const average = new Prisma.Decimal(current?.averageCost ?? '0');
    const newQuantity = Math.max(0, (current?.totalQuantity ?? 0) - params.quantity);
    const newValue = average.mul(newQuantity);
    await tx.variantCost.update({
      where: { variantId: params.variantId },
      data: {
        totalQuantity: newQuantity,
        totalValue: newValue,
        averageCost: average,
      },
    });
    await tx.variantCostLedgerEntry.create({
      data: {
        variantId: params.variantId,
        type: 'SALE_DISPATCH',
        quantityDelta: -params.quantity,
        unitCost: average,
        valueDelta: average.mul(-params.quantity),
        resultingAverageCost: average,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
      },
    });
  }

  /** Accepted return re-enters at the original recorded cost. */
  async returnAccepted(
    tx: Tx,
    params: {
      variantId: string;
      quantity: number;
      originalUnitCost: Prisma.Decimal | null;
      referenceType: string;
      referenceId: string;
    },
  ) {
    if (params.quantity <= 0) return;
    const current = await this.lock(params.variantId, tx);
    const unitCost = params.originalUnitCost ?? new Prisma.Decimal(current?.averageCost ?? '0');
    const computed = computeWeightedAverage({
      existingQuantity: current?.totalQuantity ?? 0,
      existingAverageCost: current?.averageCost ?? '0',
      incomingQuantity: params.quantity,
      incomingUnitCost: unitCost,
    });
    await this.apply(tx, {
      variantId: params.variantId,
      type: 'RETURN_ACCEPTED',
      quantityDelta: params.quantity,
      unitCost,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      newQuantity: computed.quantity,
      newValue: new Prisma.Decimal(computed.totalValue),
      newAverage: new Prisma.Decimal(computed.averageCost),
    });
  }
}
