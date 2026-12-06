import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RolesService } from './roles.service';
import { RequireAnyPermission, RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';

@ApiTags('roles')
@Controller()
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get('permissions')
  @RequireAnyPermission('user.view', 'role.manage')
  @ApiOperation({ summary: 'Permission catalog grouped for role editing' })
  listPermissions() {
    return this.rolesService.listPermissions();
  }

  @Get('roles')
  @RequireAnyPermission('user.view', 'role.manage')
  @ApiOperation({ summary: 'List roles with their permission keys' })
  list() {
    return this.rolesService.listRoles();
  }

  @Get('roles/:id')
  @RequireAnyPermission('user.view', 'role.manage')
  @ApiOperation({ summary: 'Get one role' })
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.rolesService.getRole(id);
  }

  @Post('roles')
  @RequirePermissions('role.manage')
  @ApiOperation({ summary: 'Create a custom role' })
  create(@Body() dto: CreateRoleDto, @CurrentAuth() auth: AuthContext) {
    return this.rolesService.create(dto, auth);
  }

  @Patch('roles/:id')
  @RequirePermissions('role.manage')
  @ApiOperation({ summary: 'Update role metadata or permission mapping' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.rolesService.update(id, dto, auth);
  }

  @Delete('roles/:id')
  @RequirePermissions('role.manage')
  @ApiOperation({ summary: 'Delete an unassigned custom role' })
  remove(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.rolesService.remove(id, auth);
  }
}
