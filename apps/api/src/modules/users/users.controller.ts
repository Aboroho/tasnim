import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import {
  AdminResetPasswordDto,
  CreateUserDto,
  SetUserStatusDto,
  UpdateUserDto,
  UserListQueryDto,
} from './dto/user.dto';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions('user.view')
  @ApiOperation({ summary: 'List user accounts' })
  list(@Query() query: UserListQueryDto) {
    return this.usersService.list(query);
  }

  @Get(':id')
  @RequirePermissions('user.view')
  @ApiOperation({ summary: 'Get a user account with roles and stores' })
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.usersService.get(id);
  }

  @Post()
  @RequirePermissions('user.manage')
  @ApiOperation({ summary: 'Create a user account with role and store assignments' })
  create(@Body() dto: CreateUserDto, @CurrentAuth() auth: AuthContext) {
    return this.usersService.create(dto, auth);
  }

  @Patch(':id')
  @RequirePermissions('user.manage')
  @ApiOperation({ summary: 'Update a user account, roles or store assignments' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.usersService.update(id, dto, auth);
  }

  @Post(':id/status')
  @RequirePermissions('user.manage')
  @ApiOperation({ summary: 'Activate, deactivate or suspend a user' })
  setStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SetUserStatusDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.usersService.setStatus(id, dto, auth);
  }

  @Post(':id/reset-password')
  @RequirePermissions('user.manage')
  @ApiOperation({ summary: 'Reset a password and return a one-time temporary password' })
  resetPassword(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminResetPasswordDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.usersService.resetPassword(id, dto, auth);
  }

  @Post(':id/revoke-sessions')
  @RequirePermissions('user.manage')
  @ApiOperation({ summary: 'Revoke every active session for a user' })
  revokeSessions(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.usersService.revokeSessions(id, auth);
  }
}
