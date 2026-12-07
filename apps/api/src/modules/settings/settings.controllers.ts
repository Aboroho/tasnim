import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SettingsService } from './settings.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { BulkUpdateSettingsDto, UpdateSettingDto } from './dto/settings.dto';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Public()
  @Get('public')
  @ApiOperation({ summary: 'Business identity and UI defaults for the login and shell' })
  publicSettings() {
    return this.settingsService.publicSettings();
  }

  @Get()
  @RequirePermissions('settings.view')
  @ApiOperation({ summary: 'All settings visible to the caller' })
  all(@CurrentAuth() auth: AuthContext) {
    return this.settingsService.all(auth);
  }

  @Get('sales-channels')
  @RequirePermissions('settings.view')
  @ApiOperation({ summary: 'Active sales channels for order entry' })
  channels() {
    return this.settingsService.salesChannels();
  }

  @Get(':key')
  @RequirePermissions('settings.view')
  @ApiOperation({ summary: 'Read one setting by dotted key' })
  get(@Param('key') key: string, @CurrentAuth() auth: AuthContext) {
    return this.settingsService.get(key, auth);
  }

  @Put('bulk')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Update several settings atomically per key' })
  bulk(@Body() dto: BulkUpdateSettingsDto, @CurrentAuth() auth: AuthContext) {
    return this.settingsService.bulkUpdate(dto, auth);
  }

  @Put(':key')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Create or update a setting' })
  upsert(
    @Param('key') key: string,
    @Body() dto: UpdateSettingDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.settingsService.upsert(key, dto, auth);
  }

  @Delete(':key')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Remove an override setting' })
  reset(@Param('key') key: string, @CurrentAuth() auth: AuthContext) {
    return this.settingsService.reset(key, auth);
  }
}
