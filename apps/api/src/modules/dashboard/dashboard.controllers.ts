import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('summary')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Store-scoped operational summary with alerts' })
  summary(@CurrentAuth() auth: AuthContext) {
    return this.dashboardService.summary(auth);
  }

  @Get('badges')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Navigation badge counters' })
  badges(@CurrentAuth() auth: AuthContext) {
    return this.dashboardService.badges(auth);
  }
}
