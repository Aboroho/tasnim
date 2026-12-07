import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ExchangesService } from './exchanges.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { CancelExchangeDto, CreateExchangeDto, ExchangeQueryDto } from './dto/exchange.dto';

@ApiTags('exchanges')
@Controller('exchanges')
export class ExchangesController {
  constructor(private readonly exchangesService: ExchangesService) {}

  @Get()
  @RequirePermissions('exchange.view')
  @ApiOperation({ summary: 'List exchanges for the active store' })
  list(@Query() query: ExchangeQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.exchangesService.list(query, auth);
  }

  @Get(':id')
  @RequirePermissions('exchange.view')
  @ApiOperation({ summary: 'Exchange detail with linked return and replacement order' })
  detail(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.exchangesService.detail(id, auth);
  }

  @Post()
  @RequirePermissions('exchange.manage')
  @ApiOperation({ summary: 'Create a replacement fulfilment for accepted returned goods' })
  create(@Body() dto: CreateExchangeDto, @CurrentAuth() auth: AuthContext) {
    return this.exchangesService.create(dto, auth);
  }

  @Post(':id/sync-status')
  @RequirePermissions('exchange.manage')
  @ApiOperation({ summary: 'Reflect replacement order progress on the exchange' })
  sync(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.exchangesService.syncStatus(id, auth);
  }

  @Post(':id/cancel')
  @RequirePermissions('exchange.manage')
  @ApiOperation({ summary: 'Cancel an exchange before the replacement is dispatched' })
  cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelExchangeDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.exchangesService.cancel(id, dto.reason, auth);
  }
}
