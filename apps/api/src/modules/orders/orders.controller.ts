import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import {
  BulkOrderDto,
  CancelOrderDto,
  ChangeOrderStatusDto,
  CreateOrderDto,
  DispatchOrderDto,
  OrderNoteDto,
  OrderQueryDto,
  RecordDeliveryDto,
  UpdateOrderDto,
} from './dto/order.dto';

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @RequirePermissions('order.view')
  @ApiOperation({ summary: 'Server-filtered, paginated order list' })
  list(@Query() query: OrderQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.ordersService.list(query, auth);
  }

  @Get('meta')
  @RequirePermissions('order.view')
  @ApiOperation({ summary: 'Channels, payment methods and order defaults for entry screens' })
  meta() {
    return this.ordersService.meta();
  }

  @Get(':id')
  @RequirePermissions('order.view')
  @ApiOperation({
    summary: 'Order detail with items, history, courier, settlement and return links',
  })
  detail(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.ordersService.detail(id, auth);
  }

  @Post()
  @RequirePermissions('order.create')
  @ApiOperation({ summary: 'Create an order and reserve stock atomically' })
  create(@Body() dto: CreateOrderDto, @CurrentAuth() auth: AuthContext) {
    return this.ordersService.create(dto, auth);
  }

  @Post('bulk')
  @RequirePermissions('order.create')
  @ApiOperation({ summary: 'Create multiple orders with per-row success/failure results' })
  bulk(@Body() dto: BulkOrderDto, @CurrentAuth() auth: AuthContext) {
    return this.ordersService.bulkCreate(dto.orders, auth);
  }

  @Patch(':id')
  @RequirePermissions('order.edit')
  @ApiOperation({ summary: 'Edit an order before dispatch (recalculates reservations)' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateOrderDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.ordersService.update(id, dto, auth);
  }

  @Post(':id/status')
  @RequirePermissions('order.status')
  @ApiOperation({ summary: 'Move an order through allowed lifecycle transitions' })
  changeStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ChangeOrderStatusDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.ordersService.changeStatus(id, dto, auth);
  }

  @Post(':id/cancel')
  @RequirePermissions('order.cancel')
  @ApiOperation({ summary: 'Cancel an undispatched order and release its reservation' })
  cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelOrderDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.ordersService.cancel(id, dto.reason, auth);
  }

  @Post(':id/dispatch')
  @RequirePermissions('order.dispatch')
  @ApiOperation({ summary: 'Dispatch every item together from the active store' })
  dispatch(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: DispatchOrderDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.ordersService.dispatch(id, dto.note, auth);
  }

  @Post(':id/delivery-outcomes')
  @RequirePermissions('order.delivery')
  @ApiOperation({ summary: 'Record item-level delivery, refusal, return or loss outcomes' })
  delivery(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RecordDeliveryDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.ordersService.recordDelivery(id, dto, auth);
  }

  @Post(':id/notes')
  @RequirePermissions('order.view')
  @ApiOperation({ summary: 'Append an internal order note' })
  note(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: OrderNoteDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.ordersService.addNote(id, dto.body, dto.isInternal ?? true, auth);
  }

  @Get(':id/settlement')
  @RequirePermissions('order.view')
  @ApiOperation({ summary: 'Settlement summary stored directly on the order' })
  async settlement(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    const order = await this.ordersService.detail(id, auth);
    return {
      orderId: order.id,
      courierPaymentId: order.courierPaymentId,
      courierCollectedAmount: order.courierCollectedAmount,
      courierTotalCharge: order.courierTotalCharge,
      courierReturnCharge: order.courierReturnCharge,
      courierOtherDeductions: order.courierOtherDeductions,
      courierNetPayable: order.courierNetPayable,
      courierSettlementDate: order.courierSettlementDate,
      courierSettlementStatus: order.courierSettlementStatus,
      courierSettlementUpdatedAt: order.courierSettlementUpdatedAt,
      courierSettlementBatchId: order.courierSettlementBatchId,
      allocations: order.settlementAllocations,
    };
  }
}
