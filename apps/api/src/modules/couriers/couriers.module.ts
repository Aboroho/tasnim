import { Module } from '@nestjs/common';
import { CouriersService } from './couriers.service';
import { CouriersController } from './couriers.controllers';
import { SteadfastProvider } from './steadfast.provider';

@Module({
  controllers: [CouriersController],
  providers: [CouriersService, SteadfastProvider],
  exports: [CouriersService, SteadfastProvider],
})
export class CouriersModule {}
