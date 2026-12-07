import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PurchasesService } from './purchases.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import {
  AdditionalCostInputDto,
  ApproveCostDto,
  CancelPurchaseDto,
  CreatePurchaseDto,
  PurchaseQueryDto,
  ReceivePurchaseDto,
  UpdatePurchaseDto,
} from './dto/purchase.dto';

@ApiTags('purchases')
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'List purchases for the active store' })
  list(@Query() query: PurchaseQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.purchasesService.list(query, auth);
  }

  @Get(':id')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'Purchase detail with lines, costs and receipts' })
  detail(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.purchasesService.detail(id, auth);
  }

  @Post()
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Create a purchase draft' })
  create(@Body() dto: CreatePurchaseDto, @CurrentAuth() auth: AuthContext) {
    return this.purchasesService.create(dto, auth);
  }

  @Patch(':id')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Edit a draft purchase or its lines' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePurchaseDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.purchasesService.update(id, dto, auth);
  }

  @Post(':id/confirm')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Confirm a draft purchase' })
  confirm(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.purchasesService.confirm(id, auth);
  }

  @Post(':id/receive')
  @RequirePermissions('purchase.receive')
  @ApiOperation({ summary: 'Receive quantities (supports partial and damaged receipts)' })
  receive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReceivePurchaseDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.purchasesService.receive(id, dto, auth);
  }

  @Post(':id/complete')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Mark a fully received purchase complete' })
  complete(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.purchasesService.complete(id, auth);
  }

  @Post(':id/cancel')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Cancel an unreceived purchase' })
  cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelPurchaseDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.purchasesService.cancel(id, dto.reason, auth);
  }

  @Post(':id/costs')
  @RequirePermissions('purchase.receive')
  @ApiOperation({ summary: 'Add an additional cost with an allocation basis' })
  addCost(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdditionalCostInputDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.purchasesService.addCost(id, dto, auth);
  }

  @Patch(':id/costs/:costId/approval')
  @RequirePermissions('purchase.receive')
  @ApiOperation({ summary: 'Approve or unapprove a cost before receiving' })
  approveCost(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('costId', new ParseUUIDPipe()) costId: string,
    @Body() dto: ApproveCostDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.purchasesService.approveCost(id, costId, dto.approved, auth);
  }
}

@ApiTags('purchases')
@Controller('purchase-receipts')
export class PurchaseReceiptsController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'Receipts recorded at the active store' })
  list(
    @CurrentAuth() auth: AuthContext,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.purchasesService.listReceipts(
      auth,
      Math.max(1, Number(page ?? 1)),
      Math.min(200, Math.max(1, Number(pageSize ?? 20))),
    );
  }
}
