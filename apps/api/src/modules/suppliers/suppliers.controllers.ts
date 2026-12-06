import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SuppliersService } from './suppliers.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { CreateSupplierDto, SupplierQueryDto, UpdateSupplierDto } from './dto/supplier.dto';

@ApiTags('purchases')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'List suppliers' })
  list(@Query() query: SupplierQueryDto) {
    return this.suppliersService.list(query);
  }

  @Get(':id')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'Supplier detail with recent purchase history' })
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.suppliersService.get(id);
  }

  @Post()
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Create a supplier' })
  create(@Body() dto: CreateSupplierDto, @CurrentAuth() auth: AuthContext) {
    return this.suppliersService.create(dto, auth);
  }

  @Patch(':id')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Update a supplier' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.suppliersService.update(id, dto, auth);
  }
}
