import { Module } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { OrdersController } from './orders.controller';
import { InventoryModule } from '../inventory/inventory.module';
import { VariantCostService } from '../inventory/variant-cost.service';

@Module({
  imports: [InventoryModule],
  controllers: [OrdersController],
  providers: [OrdersService, VariantCostService],
  exports: [OrdersService],
})
export class OrdersModule {}
