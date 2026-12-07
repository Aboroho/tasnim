import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { StoresService } from './stores.service';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { CreateStoreDto, UpdateStoreDto } from './dto/store.dto';

@ApiTags('stores')
@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Get('mine')
  @ApiOperation({ summary: 'Stores assigned to the current user' })
  mine(@CurrentAuth() auth: AuthContext) {
    return this.storesService.myStores(auth);
  }

  @Get()
  @RequirePermissions('settings.view')
  @ApiOperation({ summary: 'All stores (business-wide)' })
  list(@CurrentAuth() auth: AuthContext) {
    return this.storesService.list(auth);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Store details (assigned users only)' })
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.storesService.get(id, auth);
  }

  @Post()
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Create a store' })
  create(@Body() dto: CreateStoreDto, @CurrentAuth() auth: AuthContext) {
    return this.storesService.create(dto, auth);
  }

  @Patch(':id')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Update a store' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateStoreDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.storesService.update(id, dto, auth);
  }
}
