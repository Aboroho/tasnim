import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReturnsService } from './returns.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import {
  CancelReturnDto,
  CreateReturnDto,
  InspectReturnDto,
  ReceiveReturnDto,
  ReturnQueryDto,
} from './dto/return.dto';

@ApiTags('returns')
@Controller('returns')
export class ReturnsController {
  constructor(private readonly returnsService: ReturnsService) {}

  @Get()
  @RequirePermissions('return.view')
  @ApiOperation({ summary: 'List returns for the active store' })
  list(@Query() query: ReturnQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.returnsService.list(query, auth);
  }

  @Get(':id')
  @RequirePermissions('return.view')
  @ApiOperation({ summary: 'Return detail with receipt and inspection history' })
  detail(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.returnsService.detail(id, auth);
  }

  @Post()
  @RequirePermissions('return.manage')
  @ApiOperation({ summary: 'Create a return request (courier or customer)' })
  create(@Body() dto: CreateReturnDto, @CurrentAuth() auth: AuthContext) {
    return this.returnsService.create(dto, auth);
  }

  @Post(':id/expect')
  @RequirePermissions('return.manage')
  @ApiOperation({ summary: 'Mark a courier return as expected' })
  expect(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.returnsService.markExpected(id, auth);
  }

  @Post(':id/receive')
  @RequirePermissions('return.manage')
  @ApiOperation({ summary: 'Record physical receipt of returned goods' })
  receive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReceiveReturnDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.returnsService.receive(id, dto, auth);
  }

  @Post(':id/inspect')
  @RequirePermissions('return.inspect')
  @ApiOperation({ summary: 'Inspect received goods; only accepted units become sellable' })
  inspect(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: InspectReturnDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.returnsService.inspect(id, dto, auth);
  }

  @Post(':id/cancel')
  @RequirePermissions('return.manage')
  @ApiOperation({ summary: 'Cancel a return before physical receipt' })
  cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelReturnDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.returnsService.cancel(id, dto.reason, auth);
  }
}
