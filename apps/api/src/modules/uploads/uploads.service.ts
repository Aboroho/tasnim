import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { env } from '../../config/env';
import type { AuthContext } from '../../common/auth/auth.types';

const ALLOWED: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

export interface UploadInput {
  entityType?: string;
  entityId?: string;
}

interface IncomingFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

@Injectable()
export class UploadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeContext: StoreContextService,
    private readonly audit: AuditService,
  ) {}

  private baseDir() {
    return resolve(env.UPLOAD_DIR);
  }

  private publicUrl(relative: string) {
    const base = env.API_PUBLIC_URL.replace(/\/$/, '');
    return `${base}/uploads/${relative}`;
  }

  async upload(file: IncomingFile | undefined, input: UploadInput, auth: AuthContext) {
    if (!file) throw Errors.validation('A file is required in the "file" field');
    const maxBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
    if (file.size > maxBytes) {
      throw Errors.validation(`File exceeds the ${env.MAX_UPLOAD_MB}MB limit`);
    }
    const extension = ALLOWED[file.mimetype];
    if (!extension) {
      throw Errors.validation('Only JPEG, PNG, WebP images and PDF documents are allowed');
    }
    const now = new Date();
    const folder = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
    const safeExt = extname(file.originalname).toLowerCase() === extension ? extension : extension;
    const storageKey = `${folder}/${randomUUID()}${safeExt}`;
    const absolutePath = resolve(this.baseDir(), storageKey);
    await mkdir(runtimeDirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, file.buffer);

    const storeId = this.storeContext.optionalActiveStore(auth);
    const url = this.publicUrl(storageKey);
    const attachment = await this.prisma.fileAttachment.create({
      data: {
        storeId,
        entityType: input.entityType ?? 'GENERAL',
        entityId: input.entityId ?? null,
        url,
        storageKey,
        originalName: file.originalname.slice(0, 255),
        mimeType: file.mimetype,
        sizeBytes: file.size,
        uploadedById: auth.userId,
      },
    });

    await this.audit.recordAuth(auth, {
      action: 'UPLOAD',
      entityType: attachment.entityType,
      entityId: attachment.entityId,
      storeId,
      after: { attachmentId: attachment.id, storageKey, sizeBytes: file.size, mimeType: file.mimetype },
    });

    return {
      id: attachment.id,
      url,
      storageKey,
      originalName: attachment.originalName,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      entityType: attachment.entityType,
      entityId: attachment.entityId,
      createdAt: attachment.createdAt,
    };
  }

  async list(entityType: string | undefined, entityId: string | undefined, auth: AuthContext) {
    const storeId = this.storeContext.optionalActiveStore(auth);
    return this.prisma.fileAttachment.findMany({
      where: {
        ...(entityType ? { entityType } : {}),
        ...(entityId ? { entityId } : {}),
        ...(storeId ? { OR: [{ storeId }, { storeId: null }] } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async remove(id: string, auth: AuthContext) {
    const attachment = await this.prisma.fileAttachment.findUnique({ where: { id } });
    if (!attachment) throw Errors.notFound('Attachment');
    const storeId = this.storeContext.optionalActiveStore(auth);
    if (attachment.storeId && storeId && attachment.storeId !== storeId && !auth.businessWide) {
      throw Errors.storeForbidden();
    }
    const absolutePath = resolve(this.baseDir(), attachment.storageKey);
    if (!absolutePath.startsWith(this.baseDir())) {
      throw Errors.validation('Invalid attachment path');
    }
    await unlink(absolutePath).catch(() => undefined);
    await this.prisma.fileAttachment.delete({ where: { id } });
    await this.audit.recordAuth(auth, {
      action: 'DELETE',
      entityType: attachment.entityType,
      entityId: attachment.entityId,
      storeId: attachment.storeId,
      before: { attachmentId: attachment.id, storageKey: attachment.storageKey },
    });
    return { id, deleted: true };
  }
}

function runtimeDirname(path: string): string {
  const index = path.lastIndexOf('/');
  return index === -1 ? '.' : path.slice(0, index);
}
