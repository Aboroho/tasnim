import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from './common/decorators/public.decorator';

@ApiTags('meta')
@Controller()
export class AppController {
  @Public()
  @Get()
  @ApiOperation({ summary: 'API metadata' })
  info() {
    return {
      name: 'Tasnim Business Management API',
      version: '1.0.0',
      apiPrefix: '/api/v1',
      documentation: '/api/docs',
      health: '/health',
    };
  }
}
