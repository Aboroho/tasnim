import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { SequenceService } from './sequence.service';
import { StoreContextService } from './store-context.service';

@Global()
@Module({
  providers: [AuditService, SequenceService, StoreContextService],
  exports: [AuditService, SequenceService, StoreContextService],
})
export class CommonServicesModule {}
