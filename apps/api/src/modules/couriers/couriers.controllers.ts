import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CouriersService } from './couriers.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { BookCourierDto, BulkBookCourierDto, CourierBookingQueryDto } from './dto/courier.dto';

@ApiTags('couriers')
@Controller('couriers')
export class CouriersController {
  constructor(private readonly couriersService: CouriersService) {}

  @Get('providers')
  @RequirePermissions('courier.view')
  @ApiOperation({ summary: 'Available courier providers and credential status' })
  providers() {
    return this.couriersService.providers();
  }

  @Get('ping')
  @RequirePermissions('courier.view')
  @ApiOperation({ summary: 'Provider reachability check' })
  ping() {
    return this.couriersService.ping();
  }

  @Get('bookings')
  @RequirePermissions('courier.view')
  @ApiOperation({ summary: 'List courier bookings for the active store' })
  list(@Query() query: CourierBookingQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.couriersService.listBookings(query, auth);
  }

  @Get('bookings/:id')
  @RequirePermissions('courier.view')
  @ApiOperation({ summary: 'Booking detail with immutable provider snapshots' })
  detail(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.couriersService.bookingDetail(id, auth);
  }

  @Post('orders/:orderId/book')
  @RequirePermissions('courier.book')
  @ApiOperation({ summary: 'Create a Steadfast consignment for an order' })
  book(
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: BookCourierDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.couriersService.book(orderId, dto, auth);
  }

  @Post('bookings/bulk')
  @RequirePermissions('courier.book')
  @ApiOperation({ summary: 'Book up to 50 orders sequentially with per-order results' })
  bulk(@Body() dto: BulkBookCourierDto, @CurrentAuth() auth: AuthContext) {
    return this.couriersService.bulkBook(dto.orderIds, auth);
  }

  @Post('bookings/:id/sync')
  @RequirePermissions('courier.track')
  @ApiOperation({ summary: 'Pull the latest tracking status from the provider' })
  sync(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.couriersService.syncTracking(id, auth);
  }

  @Post('orders/:orderId/sync')
  @RequirePermissions('courier.track')
  @ApiOperation({ summary: 'Sync tracking for the latest booking of an order' })
  syncOrder(@Param('orderId', new ParseUUIDPipe()) orderId: string, @CurrentAuth() auth: AuthContext) {
    return this.couriersService.syncByOrder(orderId, auth);
  }
}
