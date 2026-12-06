import { Module } from '@nestjs/common';
import { AuditController } from './audit.controllers';

@Module({
  controllers: [AuditController],
})
export class AuditModule {}
