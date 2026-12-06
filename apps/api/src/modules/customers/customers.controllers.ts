import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CustomersService } from './customers.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { CreateCustomerDto, CustomerQueryDto, UpdateCustomerDto } from './dto/customer.dto';

@ApiTags('customers')
@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'Search customers by name or phone' })
  list(@Query() query: CustomerQueryDto) {
    return this.customersService.list(query);
  }

  @Get(':id')
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'Customer details with orders and returns visible to the active store' })
  detail(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.customersService.detail(id, auth);
  }

  @Post()
  @RequirePermissions('customer.manage')
  @ApiOperation({ summary: 'Create a customer' })
  create(@Body() dto: CreateCustomerDto, @CurrentAuth() auth: AuthContext) {
    return this.customersService.create(dto, auth);
  }

  @Patch(':id')
  @RequirePermissions('customer.manage')
  @ApiOperation({ summary: 'Update a customer' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCustomerDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.customersService.update(id, dto, auth);
  }
}
