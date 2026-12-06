import { Module } from '@nestjs/common';
import { ReturnsService } from './returns.service';
import { ReturnsController } from './returns.controllers';
import { InventoryModule } from '../inventory/inventory.module';
import { VariantCostService } from '../inventory/variant-cost.service';

@Module({
  imports: [InventoryModule],
  controllers: [ReturnsController],
  providers: [ReturnsService, VariantCostService],
  exports: [ReturnsService],
})
export class ReturnsModule {}
