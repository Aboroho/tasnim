import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import {
  DateRangeQueryDto,
  ProductPerformanceQueryDto,
  SalesReportQueryDto,
  StockMovementReportQueryDto,
} from './dto/report.dto';

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('sales')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Sales, discount, charge and delivered-revenue summary' })
  sales(@Query() query: SalesReportQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.reportsService.sales(query, auth);
  }

  @Get('products')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Product and variant performance' })
  products(@Query() query: ProductPerformanceQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.reportsService.productPerformance(query, auth);
  }

  @Get('inventory-valuation')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Stock on hand valued at business-wide weighted average cost' })
  valuation(@CurrentAuth() auth: AuthContext) {
    return this.reportsService.inventoryValuation(auth);
  }

  @Get('purchases')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Purchase totals, supplier liabilities and receipt quantities' })
  purchases(@Query() query: DateRangeQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.reportsService.purchases(query, auth);
  }

  @Get('returns')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Return volumes by reason and status' })
  returns(@Query() query: DateRangeQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.reportsService.returns(query, auth);
  }

  @Get('settlements')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Courier settlement totals by batch (operational, not accounting)' })
  settlements(@Query() query: DateRangeQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.reportsService.settlements(query, auth);
  }

  @Get('customers')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Customer counts and top customers by order value' })
  customers(@Query() query: DateRangeQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.reportsService.customers(query, auth);
  }

  @Get('stock-movements')
  @RequirePermissions('report.view')
  @ApiOperation({ summary: 'Immutable inventory movements by type' })
  movements(@Query() query: StockMovementReportQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.reportsService.stockMovements(query, auth);
  }
}
