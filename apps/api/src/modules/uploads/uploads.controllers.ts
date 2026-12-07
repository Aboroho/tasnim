import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { UploadsService } from './uploads.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';

class UploadBodyDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  entityType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  entityId?: string;
}

class AttachmentQueryDto {
  @IsOptional()
  @IsString()
  entityType?: string;

  @IsOptional()
  @IsString()
  entityId?: string;
}

@ApiTags('uploads')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post()
  @RequirePermissions('product.manage')
  @UseInterceptors(
    FileInterceptor('file', {
      // Hard cap here; the configured MAX_UPLOAD_MB is enforced in the service.
      limits: { fileSize: 25 * 1024 * 1024, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        entityType: { type: 'string' },
        entityId: { type: 'string' },
      },
      required: ['file'],
    },
  })
  @ApiOperation({ summary: 'Upload a product image or document to local storage' })
  upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: UploadBodyDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.uploadsService.upload(file, { entityType: body.entityType, entityId: body.entityId }, auth);
  }

  @Get()
  @RequirePermissions('product.view')
  @ApiOperation({ summary: 'List attachments for an entity' })
  list(@Query() query: AttachmentQueryDto, @CurrentAuth() auth: AuthContext) {
    return this.uploadsService.list(query.entityType, query.entityId, auth);
  }

  @Delete(':id')
  @RequirePermissions('product.archive')
  @ApiOperation({ summary: 'Delete an attachment and its stored file' })
  remove(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.uploadsService.remove(id, auth);
  }
}
