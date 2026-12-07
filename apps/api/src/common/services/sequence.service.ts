import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

/**
 * Atomic document numbering backed by MySQL. Uses an upsert so concurrent
 * requests cannot allocate the same number.
 */
@Injectable()
export class SequenceService {
  constructor(private readonly prisma: PrismaService) {}

  async next(key: string, client: Tx | PrismaService = this.prisma): Promise<number> {
    await client.$executeRaw`
      INSERT INTO \`DocumentSequence\` (\`id\`, \`key\`, \`value\`, \`updatedAt\`)
      VALUES (UUID(), ${key}, 1, NOW(3))
      ON DUPLICATE KEY UPDATE \`value\` = \`value\` + 1, \`updatedAt\` = NOW(3)
    `;
    const rows = await client.$queryRaw<Array<{ value: bigint | number }>>`
      SELECT \`value\` FROM \`DocumentSequence\` WHERE \`key\` = ${key} LIMIT 1
    `;
    return Number(rows[0]?.value ?? 1);
  }

  /** e.g. ORD-20261206-0001 */
  async nextFormatted(prefix: string, dateKey: string, client: Tx | PrismaService = this.prisma): Promise<string> {
    const value = await this.next(`${prefix}:${dateKey}`, client);
    return `${prefix}-${dateKey}-${String(value).padStart(4, '0')}`;
  }
}
