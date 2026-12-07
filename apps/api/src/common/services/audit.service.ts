import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { currentRequestContext } from '../context/request-context';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthContext } from '../auth/auth.types';

type Tx = Prisma.TransactionClient;

export interface AuditInput {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  userId?: string | null;
  userName?: string | null;
  storeId?: string | null;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'tokenHash',
  'token',
  'secret',
  'secretKey',
  'apiKey',
  'authorization',
  'cookie',
]);

/** Removes credentials recursively before persisting audit payloads. */
export function sanitizeAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.slice(0, 100).map((v) => sanitizeAuditValue(v, depth + 1));
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) continue;
      output[key] = sanitizeAuditValue(entry, depth + 1);
    }
    return output;
  }
  return value;
}

/**
 * Immutable audit trail. Rows are only ever inserted; no update/delete path
 * exists in the application.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditInput, tx?: Tx): Promise<void> {
    const ctx = currentRequestContext();
    const client = tx ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          userId: input.userId ?? ctx?.userId ?? null,
          userName: input.userName ?? null,
          storeId: input.storeId ?? ctx?.storeId ?? null,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          before: (sanitizeAuditValue(input.before) ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          after: (sanitizeAuditValue(input.after) ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          reason: input.reason ?? null,
          ipAddress: ctx?.ip ?? null,
          userAgent: ctx?.userAgent ?? null,
          requestId: ctx?.requestId ?? null,
        },
      });
    } catch (error) {
      // Auditing must never break the business operation, but it is logged loudly.
      this.logger.error(`Failed to write audit log for ${input.entityType}/${input.action}`, error as Error);
    }
  }

  recordAuth(auth: AuthContext, input: AuditInput): Promise<void> {
    return this.record({
      ...input,
      userId: input.userId ?? auth.userId,
      userName: input.userName ?? auth.name,
      storeId: input.storeId ?? auth.activeStoreId,
    });
  }
}
