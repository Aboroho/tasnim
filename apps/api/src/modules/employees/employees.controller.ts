import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { EmployeesService } from './employees.service';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';

@ApiTags('employees')
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @RequirePermissions('employee.view')
  @ApiOperation({ summary: 'Employees of the active store' })
  list(
    @CurrentAuth() auth: AuthContext,
    @Headers('x-store-id') storeId?: string,
    @Query('search') search?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.employeesService.list(auth, storeId, search, includeInactive === 'true');
  }

  @Post()
  @RequirePermissions('employee.manage')
  @ApiOperation({ summary: 'Add an employee to the active store' })
  create(
    @Body() dto: CreateEmployeeDto,
    @CurrentAuth() auth: AuthContext,
    @Headers('x-store-id') storeId?: string,
  ) {
    return this.employeesService.create(dto, auth, storeId);
  }

  @Patch(':id')
  @RequirePermissions('employee.manage')
  @ApiOperation({ summary: 'Update an employee in the active store' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateEmployeeDto,
    @CurrentAuth() auth: AuthContext,
    @Headers('x-store-id') storeId?: string,
  ) {
    return this.employeesService.update(id, dto, auth, storeId);
  }
}
