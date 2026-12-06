import { Module } from '@nestjs/common';
import { PurchasesService } from './purchases.service';
import { PurchasesController, PurchaseReceiptsController } from './purchases.controllers';
import { InventoryModule } from '../inventory/inventory.module';
import { VariantCostService } from '../inventory/variant-cost.service';

@Module({
  imports: [InventoryModule],
  controllers: [PurchasesController, PurchaseReceiptsController],
  providers: [PurchasesService, VariantCostService],
  exports: [PurchasesService],
})
export class PurchasesModule {}
