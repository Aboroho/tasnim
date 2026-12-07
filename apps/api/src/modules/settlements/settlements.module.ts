import { Module } from '@nestjs/common';
import { SettlementsService } from './settlements.service';
import { SettlementsController } from './settlements.controllers';
import { CouriersModule } from '../couriers/couriers.module';
import { AccountingModule } from '../accounting/accounting.module';

@Module({
  imports: [CouriersModule, AccountingModule],
  controllers: [SettlementsController],
  providers: [SettlementsService],
  exports: [SettlementsService],
})
export class SettlementsModule {}
