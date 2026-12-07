import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SettlementsService } from './settlements.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import {
  ConfirmSettlementDto,
  CorrectSettlementDto,
  FetchSettlementDto,
  IgnoreSettlementLineDto,
  SettlementQueryDto,
} from './dto/settlement.dto';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

class PaymentPageQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;
}

@ApiTags('settlements')
@Controller('settlements')
export class SettlementsController {
  constructor(private readonly settlementsService: SettlementsService) {}

  @Get()
  @RequirePermissions('settlement.view')
  @ApiOperation({ summary: 'List courier settlements (payment batches)' })
  list(@Query() query: SettlementQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.settlementsService.list(query, auth);
  }

  @Post('sync')
  @RequirePermissions('settlement.fetch')
  @ApiOperation({ summary: 'Synchronize payment IDs from the verified provider payments list and fetch detailed snapshots idempotently' })
  syncPayments(@Query() query: PaymentPageQuery, @CurrentAuth() auth: AuthContext) {
    return this.settlementsService.syncPayments(query.page, auth);
  }

  @Get('payments')
  @RequirePermissions('settlement.fetch')
  @ApiOperation({ summary: 'List provider payment batches (read-only, 10 per page upstream)' })
  payments(@Query() query: PaymentPageQuery, @CurrentAuth() auth: AuthContext) {
    return this.settlementsService.listPayments(query.page, auth);
  }

  @Get(':id')
  @RequirePermissions('settlement.view')
  @ApiOperation({ summary: 'Settlement detail with snapshots, lines and corrections' })
  detail(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.settlementsService.detail(id, auth);
  }

  @Get(':id/orders')
  @RequirePermissions('settlement.view')
  @ApiOperation({ summary: 'Per-order settlement columns derived from this payment' })
  orders(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.settlementsService.ordersForSettlement(id, auth);
  }

  @Post('fetch')
  @RequirePermissions('settlement.fetch')
  @ApiOperation({ summary: 'Fetch a payment by Payment ID; idempotent for unchanged payloads' })
  fetch(@Body() dto: FetchSettlementDto, @CurrentAuth() auth: AuthContext) {
    return this.settlementsService.fetch(dto, auth);
  }

  @Post(':id/confirm')
  @RequirePermissions('settlement.confirm')
  @ApiOperation({ summary: 'Apply settlement values to matched orders and lock the batch' })
  confirm(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ConfirmSettlementDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.settlementsService.confirm(id, dto, auth);
  }

  @Post(':id/corrections')
  @RequirePermissions('settlement.correct')
  @ApiOperation({ summary: 'Correct a confirmed settlement line and keep an audit trail' })
  correct(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CorrectSettlementDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.settlementsService.correct(id, dto, auth);
  }

  @Post('lines/:lineId/remove')
  @RequirePermissions('settlement.correct')
  @ApiOperation({ summary: 'Mark a settlement line as ignored with a reason' })
  remove(
    @Param('lineId', new ParseUUIDPipe()) lineId: string,
    @Body() dto: IgnoreSettlementLineDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.settlementsService.removeFromSettlement(lineId, dto.reason, auth);
  }
}
