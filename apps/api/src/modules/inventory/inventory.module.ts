import { Module } from '@nestjs/common';
import { InventoryLedgerService } from './inventory-ledger.service';
import { InventoryService } from './inventory.service';
import { TransfersService } from './transfers.service';
import {
  InventoryController,
  StockAdjustmentsController,
  TransfersController,
} from './inventory.controllers';

@Module({
  controllers: [InventoryController, StockAdjustmentsController, TransfersController],
  providers: [InventoryLedgerService, InventoryService, TransfersService],
  exports: [InventoryLedgerService],
})
export class InventoryModule {}
