import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { TransfersService } from './transfers.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import {
  CancelTransferDto,
  CreateAdjustmentDto,
  CreateTransferDto,
  DispatchTransferDto,
  InventoryQueryDto,
  MovementQueryDto,
  ReceiveTransferDto,
  TransferQueryDto,
} from './dto/inventory.dto';

@ApiTags('inventory')
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('products')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Parent-product inventory with complete variant totals, paginated by product' })
  products(@Query() query: InventoryQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.inventoryService.productsOverview(query, auth);
  }

  @Get()
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Stock overview for the active store' })
  overview(@Query() query: InventoryQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.inventoryService.overview(query, auth);
  }

  @Get('summary')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Aggregated stock summary, low-stock count and stock value' })
  summary(@CurrentAuth() auth: AuthContext, @Query('storeId') storeId?: string) {
    return this.inventoryService.summary(auth, storeId);
  }

  @Get('movements')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Stock movement history' })
  movements(@Query() query: MovementQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.inventoryService.movements(query, auth);
  }

  @Get('variants/:id')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Variant stock detail across accessible stores' })
  variant(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.inventoryService.variantDetail(id, auth);
  }
}

@ApiTags('inventory')
@Controller('stock-adjustments')
export class StockAdjustmentsController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List stock adjustments for the active store' })
  list(
    @CurrentAuth() auth: AuthContext,
    @Headers('x-store-id') storeId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.inventoryService.listAdjustments(
      auth,
      storeId,
      Math.max(1, Number(page ?? 1)),
      Math.min(200, Math.max(1, Number(pageSize ?? 20))),
    );
  }

  @Post()
  @RequirePermissions('inventory.adjust')
  @ApiOperation({ summary: 'Apply a stock adjustment (never overwrites balances)' })
  create(
    @Body() dto: CreateAdjustmentDto,
    @CurrentAuth() auth: AuthContext,
    @Headers('x-store-id') storeId?: string,
  ) {
    return this.inventoryService.createAdjustment(dto, auth, storeId);
  }
}

@ApiTags('inventory')
@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfersService: TransfersService) {}

  @Get()
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List transfers involving the active store' })
  list(@Query() query: TransferQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.transfersService.list(query, auth);
  }

  @Get(':id')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Transfer details with discrepancies and receipt progress' })
  detail(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.transfersService.detail(id, auth);
  }

  @Post()
  @RequirePermissions('inventory.transfer')
  @ApiOperation({ summary: 'Create a store transfer from the active store' })
  create(@Body() dto: CreateTransferDto, @CurrentAuth() auth: AuthContext) {
    return this.transfersService.create(dto, auth);
  }

  @Post(':id/dispatch')
  @RequirePermissions('inventory.transfer')
  @ApiOperation({ summary: 'Dispatch a draft transfer (decreases source stock)' })
  dispatch(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: DispatchTransferDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.transfersService.dispatch(id, dto, auth);
  }

  @Post(':id/receive')
  @RequirePermissions('inventory.transfer')
  @ApiOperation({ summary: 'Receive a dispatched transfer at the destination store' })
  receive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReceiveTransferDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.transfersService.receive(id, dto, auth);
  }

  @Post(':id/cancel')
  @RequirePermissions('inventory.transfer')
  @ApiOperation({ summary: 'Cancel a draft transfer' })
  cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelTransferDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.transfersService.cancel(id, dto, auth);
  }
}
