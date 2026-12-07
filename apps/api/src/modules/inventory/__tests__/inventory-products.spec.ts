import { InventoryService } from '../inventory.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { StoreContextService } from '../../../common/services/store-context.service';
import type { InventoryLedgerService } from '../inventory-ledger.service';
import type { AuditService } from '../../../common/services/audit.service';
import type { SequenceService } from '../../../common/services/sequence.service';
import type { AuthContext } from '../../../common/auth/auth.types';
import type { InventoryQueryDto } from '../dto/inventory.dto';

describe('InventoryService.productsOverview', () => {
  it('aggregates all active-store variant balances before returning a parent product', async () => {
    const product = {
      id: 'product-1',
      name: 'Everyday heel',
      baseSku: 'EH01',
      status: 'ACTIVE',
      images: [{ url: '/shoe.jpg' }],
      variants: [
        {
          id: 'variant-1', sku: 'EH01-BLK-36', status: 'ACTIVE',
          attributeValues: [{ attributeValue: { attribute: { name: 'Color' }, value: 'Black' } }],
          balances: [{ onHand: 5, reserved: 2, withCourier: 1, inTransitOut: 0, damaged: 1, awaitingInspection: 0 }],
          cost: { averageCost: { toString: () => '300.000000' } },
        },
        {
          id: 'variant-2', sku: 'EH01-BLK-37', status: 'INACTIVE',
          attributeValues: [{ attributeValue: { attribute: { name: 'Color' }, value: 'Black' } }],
          balances: [{ onHand: 4, reserved: 1, withCourier: 0, inTransitOut: 2, damaged: 0, awaitingInspection: 1 }],
          cost: null,
        },
      ],
    };
    const findMany = jest.fn().mockResolvedValue([product]);
    const count = jest.fn().mockResolvedValue(1);
    const prisma = {
      product: { findMany, count },
      $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
    } as unknown as PrismaService;
    const storeContext = { requireActiveStore: jest.fn().mockReturnValue('store-1') } as unknown as StoreContextService;
    const service = new InventoryService(
      prisma,
      {} as InventoryLedgerService,
      storeContext,
      {} as AuditService,
      {} as SequenceService,
    );

    const result = await service.productsOverview(
      { page: 1, pageSize: 20 } as InventoryQueryDto,
      { userId: 'user-1', activeStoreId: 'store-1', stores: [], businessWide: false } as unknown as AuthContext,
    );

    expect(result.items).toHaveLength(1);
    expect(result.items[0].totals).toEqual({
      onHand: 9,
      reserved: 3,
      available: 6,
      withCourier: 1,
      inTransitOut: 2,
      damaged: 1,
      awaitingInspection: 1,
    });
    expect(result.items[0].variants.map((variant) => variant.available)).toEqual([3, 3]);
    expect(findMany.mock.calls[0][0].include.variants.include.balances.where.storeId).toBe('store-1');
    expect(storeContext.requireActiveStore).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-1' }));
  });
});
