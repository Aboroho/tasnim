import { Injectable } from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';

type Tx = Prisma.TransactionClient;

export interface MovementReference {
  type: string;
  id: string;
  note?: string;
  createdById?: string;
  metadata?: Prisma.InputJsonValue;
}

export interface BalanceSnapshot {
  onHand: number;
  reserved: number;
  damaged: number;
  awaitingInspection: number;
  withCourier: number;
  inTransitOut: number;
}

/**
 * The ONLY code path that mutates inventory balances.
 *
 * Every operation is a conditional atomic UPDATE inside the caller's
 * transaction, followed by a movement row recording deltas and resulting
 * balances. Conditional updates prevent negative available stock under
 * concurrency without holding application-level locks.
 */
@Injectable()
export class InventoryLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureBalance(tx: Tx, storeId: string, variantId: string): Promise<void> {
    await tx.$executeRaw`
      INSERT IGNORE INTO \`InventoryBalance\`
        (\`id\`, \`storeId\`, \`variantId\`, \`onHand\`, \`reserved\`, \`damaged\`,
         \`awaitingInspection\`, \`withCourier\`, \`inTransitOut\`, \`version\`, \`createdAt\`, \`updatedAt\`)
      VALUES (UUID(), ${storeId}, ${variantId}, 0, 0, 0, 0, 0, 0, 0, NOW(3), NOW(3))
    `;
  }

  private async readBalance(tx: Tx, storeId: string, variantId: string): Promise<BalanceSnapshot> {
    const rows = await tx.$queryRaw<Array<BalanceSnapshot>>`
      SELECT \`onHand\`, \`reserved\`, \`damaged\`, \`awaitingInspection\`, \`withCourier\`, \`inTransitOut\`
      FROM \`InventoryBalance\`
      WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) throw Errors.notFound('Inventory balance');
    return row;
  }

  private async recordMovement(
    tx: Tx,
    params: {
      storeId: string;
      variantId: string;
      type: InventoryMovementType;
      deltas: Partial<BalanceSnapshot>;
      after: BalanceSnapshot;
      ref: MovementReference;
    },
  ): Promise<void> {
    const { storeId, variantId, type, deltas, after, ref } = params;
    await tx.inventoryMovement.create({
      data: {
        storeId,
        variantId,
        type,
        onHandDelta: deltas.onHand ?? 0,
        reservedDelta: deltas.reserved ?? 0,
        damagedDelta: deltas.damaged ?? 0,
        awaitingInspectionDelta: deltas.awaitingInspection ?? 0,
        withCourierDelta: deltas.withCourier ?? 0,
        inTransitOutDelta: deltas.inTransitOut ?? 0,
        onHandAfter: after.onHand,
        reservedAfter: after.reserved,
        referenceType: ref.type,
        referenceId: ref.id,
        note: ref.note ?? null,
        createdById: ref.createdById ?? null,
        metadata: ref.metadata,
      },
    });
  }

  private async apply(
    tx: Tx,
    params: {
      storeId: string;
      variantId: string;
      type: InventoryMovementType;
      sql: Prisma.Sql;
      deltas: Partial<BalanceSnapshot>;
      ref: MovementReference;
      insufficient?: { requested: number; available: number };
    },
  ): Promise<BalanceSnapshot> {
    await this.ensureBalance(tx, params.storeId, params.variantId);
    const affected = await tx.$executeRaw(params.sql);
    if (affected !== 1) {
      const balance = await this.readBalance(tx, params.storeId, params.variantId);
      const available = Math.max(0, balance.onHand - balance.reserved);
      throw Errors.insufficientStock(
        params.insufficient ?? {
          variantId: params.variantId,
          storeId: params.storeId,
          requested: params.deltas.onHand ? Math.abs(params.deltas.onHand) : undefined,
          available,
        },
      );
    }
    const after = await this.readBalance(tx, params.storeId, params.variantId);
    await this.recordMovement(tx, {
      storeId: params.storeId,
      variantId: params.variantId,
      type: params.type,
      deltas: params.deltas,
      after,
      ref: params.ref,
    });
    return after;
  }

  /** Reserve stock for an order. Fails when available < quantity. */
  reserve(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'SALE_RESERVE',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`reserved\` = \`reserved\` + ${quantity}, \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
          AND \`onHand\` - \`reserved\` >= ${quantity}
      `,
      deltas: { reserved: quantity },
      ref,
    });
  }

  releaseReservation(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'SALE_RESERVATION_RELEASE',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`reserved\` = \`reserved\` - ${quantity}, \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
          AND \`reserved\` >= ${quantity}
      `,
      deltas: { reserved: -quantity },
      ref,
    });
  }

  /** Dispatch: physical stock leaves the store into courier custody. */
  dispatch(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'SALE_DISPATCH',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`onHand\` = \`onHand\` - ${quantity},
            \`reserved\` = \`reserved\` - ${quantity},
            \`withCourier\` = \`withCourier\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
          AND \`onHand\` >= ${quantity} AND \`reserved\` >= ${quantity}
      `,
      deltas: { onHand: -quantity, reserved: -quantity, withCourier: quantity },
      ref,
    });
  }

  /** Confirmed delivery: goods leave courier custody permanently. */
  delivered(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'SALE_DELIVERED',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`withCourier\` = \`withCourier\` - ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId} AND \`withCourier\` >= ${quantity}
      `,
      deltas: { withCourier: -quantity },
      ref: { ...ref, note: ref.note ?? 'Courier delivery confirmed' },
    });
  }

  /** Courier return physically received: move to awaiting inspection (not sellable). */
  returnReceived(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'SALE_RETURN_PENDING_INSPECTION',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`withCourier\` = \`withCourier\` - ${quantity},
            \`awaitingInspection\` = \`awaitingInspection\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId} AND \`withCourier\` >= ${quantity}
      `,
      deltas: { withCourier: -quantity, awaitingInspection: quantity },
      ref,
    });
  }

  /** Customer return physically received for an already-delivered item. */
  customerReturnReceived(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'SALE_RETURN_PENDING_INSPECTION',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`awaitingInspection\` = \`awaitingInspection\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
      `,
      deltas: { awaitingInspection: quantity },
      ref,
    });
  }

  /** Return inspection: accepted goods become sellable again. */
  returnAccepted(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'SALE_RETURN_ACCEPTED',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`awaitingInspection\` = \`awaitingInspection\` - ${quantity},
            \`onHand\` = \`onHand\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId} AND \`awaitingInspection\` >= ${quantity}
      `,
      deltas: { awaitingInspection: -quantity, onHand: quantity },
      ref,
    });
  }

  /** Return inspection: rejected/damaged goods never become sellable. */
  returnRejected(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'SALE_RETURN_REJECTED',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`awaitingInspection\` = \`awaitingInspection\` - ${quantity},
            \`damaged\` = \`damaged\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId} AND \`awaitingInspection\` >= ${quantity}
      `,
      deltas: { awaitingInspection: -quantity, damaged: quantity },
      ref,
    });
  }

  /** Goods lost or destroyed in courier custody: no stock returns. */
  courierLoss(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'COURIER_LOSS',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`withCourier\` = \`withCourier\` - ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId} AND \`withCourier\` >= ${quantity}
      `,
      deltas: { withCourier: -quantity },
      ref,
    });
  }

  purchaseReceipt(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'PURCHASE_RECEIPT',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`onHand\` = \`onHand\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
      `,
      deltas: { onHand: quantity },
      ref,
    });
  }

  /** Goods received damaged/rejected from a purchase: recorded, never sellable. */
  purchaseReceiptDamaged(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'DAMAGE',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`damaged\` = \`damaged\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
      `,
      deltas: { damaged: quantity },
      ref,
    });
  }

  transferOut(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'TRANSFER_OUT',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`onHand\` = \`onHand\` - ${quantity},
            \`inTransitOut\` = \`inTransitOut\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId} AND \`onHand\` >= ${quantity}
      `,
      deltas: { onHand: -quantity, inTransitOut: quantity },
      ref,
    });
  }

  /** Destination receipt: add stock to the receiving store. */
  transferIn(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'TRANSFER_IN',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`onHand\` = \`onHand\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
      `,
      deltas: { onHand: quantity },
      ref,
    });
  }

  /** Source-side bookkeeping: goods in transit have now been received. */
  transferInTransitCleared(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'TRANSFER_IN_TRANSIT_CLEARED',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`inTransitOut\` = \`inTransitOut\` - ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId} AND \`inTransitOut\` >= ${quantity}
      `,
      deltas: { inTransitOut: -quantity },
      ref,
    });
  }

  adjustmentIn(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'ADJUSTMENT_IN',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`onHand\` = \`onHand\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
      `,
      deltas: { onHand: quantity },
      ref,
    });
  }

  adjustmentOut(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'ADJUSTMENT_OUT',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`onHand\` = \`onHand\` - ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId} AND \`onHand\` >= ${quantity}
      `,
      deltas: { onHand: -quantity },
      ref,
    });
  }

  damage(tx: Tx, storeId: string, variantId: string, quantity: number, ref: MovementReference) {
    return this.apply(tx, {
      storeId,
      variantId,
      type: 'DAMAGE',
      sql: Prisma.sql`
        UPDATE \`InventoryBalance\`
        SET \`onHand\` = \`onHand\` - ${quantity},
            \`damaged\` = \`damaged\` + ${quantity},
            \`version\` = \`version\` + 1, \`updatedAt\` = NOW(3)
        WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId} AND \`onHand\` >= ${quantity}
      `,
      deltas: { onHand: -quantity, damaged: quantity },
      ref,
    });
  }

  async balanceFor(storeId: string, variantId: string): Promise<BalanceSnapshot | null> {
    const rows = await this.prisma.$queryRaw<Array<BalanceSnapshot>>`
      SELECT \`onHand\`, \`reserved\`, \`damaged\`, \`awaitingInspection\`, \`withCourier\`, \`inTransitOut\`
      FROM \`InventoryBalance\`
      WHERE \`storeId\` = ${storeId} AND \`variantId\` = ${variantId}
      LIMIT 1
    `;
    return rows[0] ?? null;
  }
}
