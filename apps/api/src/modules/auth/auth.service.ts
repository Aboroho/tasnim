import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessException, Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import type { AuthContext } from '../../common/auth/auth.types';
import { buildPermissions, buildStores, userWithAccessInclude } from './auth.util';
import type { ChangePasswordDto, LoginDto } from './dto/login.dto';
import { addDays } from '../../common/utils/date';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const BCRYPT_ROUNDS = 12;

export interface LoginResult {
  user: {
    id: string;
    name: string;
    email: string;
    mustChangePassword: boolean;
  };
  permissions: string[];
  roles: string[];
  stores: Array<{ id: string; code: string; name: string; isDefault: boolean }>;
  activeStoreId: string | null;
  sessionToken: string;
  csrfToken: string;
  expiresAt: Date;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  static hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async login(dto: LoginDto, meta: { ip?: string; userAgent?: string }): Promise<LoginResult> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: userWithAccessInclude,
    });

    const genericFailure = new BusinessException(
      'INVALID_CREDENTIALS',
      'Incorrect email or password',
      401,
    );

    if (!user) {
      // Constant-ish work to reduce account enumeration timing signals.
      await bcrypt.compare(dto.password, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinvalid');
      throw genericFailure;
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new BusinessException(
        'ACCOUNT_LOCKED',
        'Too many failed attempts. Try again later or contact an administrator.',
        423,
      );
    }
    if (user.status !== 'ACTIVE') {
      throw new BusinessException('ACCOUNT_INACTIVE', 'This account is not active', 403);
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      const failed = user.failedLoginCount + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: failed,
          lockedUntil:
            failed >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000) : null,
        },
      });
      await this.audit.record({
        action: 'LOGIN',
        entityType: 'User',
        entityId: user.id,
        userId: user.id,
        userName: user.name,
        reason: 'Failed login attempt',
      });
      throw genericFailure;
    }

    const stores = buildStores(user);
    if (stores.length === 0) {
      throw new BusinessException(
        'NO_STORE_ASSIGNED',
        'No active store is assigned to this account. Contact an administrator.',
        403,
      );
    }
    let activeStoreId: string | null = null;
    if (dto.storeId) {
      if (!stores.some((store) => store.id === dto.storeId)) {
        throw Errors.storeForbidden();
      }
      activeStoreId = dto.storeId;
    } else if (stores.length === 1) {
      activeStoreId = stores[0].id;
    }

    const sessionToken = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(32).toString('base64url');
    const ttlDays = Number(this.config.get<string>('SESSION_TTL_DAYS') ?? 7);
    const expiresAt = addDays(new Date(), ttlDays);

    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: AuthService.hashToken(sessionToken),
        activeStoreId,
        ipAddress: meta.ip ?? null,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
        expiresAt,
      },
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const { permissions, roles } = buildPermissions(user);
    await this.audit.record({
      action: 'LOGIN',
      entityType: 'User',
      entityId: user.id,
      userId: user.id,
      userName: user.name,
      storeId: activeStoreId,
      after: { sessionId: session.id },
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        mustChangePassword: user.mustChangePassword,
      },
      permissions,
      roles,
      stores,
      activeStoreId,
      sessionToken,
      csrfToken,
      expiresAt,
    };
  }

  async logout(sessionId: string, auth: AuthContext): Promise<{ loggedOut: true }> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.recordAuth(auth, { action: 'LOGOUT', entityType: 'Session', entityId: sessionId });
    return { loggedOut: true };
  }

  async me(auth: AuthContext): Promise<AuthContext> {
    return auth;
  }

  async switchStore(auth: AuthContext, storeId: string): Promise<AuthContext> {
    if (!auth.stores.some((store) => store.id === storeId)) {
      throw Errors.storeForbidden();
    }
    if (!auth.permissions.includes('*') && !auth.permissions.includes('store.switch')) {
      throw Errors.forbidden('You do not have permission to switch stores');
    }
    if (auth.activeStoreId === storeId) return auth;

    await this.prisma.session.update({
      where: { id: auth.sessionId },
      data: { activeStoreId: storeId },
    });

    const store = auth.stores.find((entry) => entry.id === storeId)!;
    await this.audit.record({
      action: 'STORE_SWITCH',
      entityType: 'Session',
      entityId: auth.sessionId,
      userId: auth.userId,
      userName: auth.name,
      storeId,
      before: { activeStoreId: auth.activeStoreId },
      after: { activeStoreId: storeId, storeCode: store.code },
    });

    return { ...auth, activeStoreId: storeId };
  }

  async changePassword(auth: AuthContext, dto: ChangePasswordDto): Promise<{ changed: true }> {
    if (dto.currentPassword === dto.newPassword) {
      throw Errors.validation('New password must differ from the current password');
    }
    const user = await this.prisma.user.findUnique({ where: { id: auth.userId } });
    if (!user) throw Errors.unauthorized();
    const matches = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!matches) throw new BusinessException('INVALID_PASSWORD', 'Current password is incorrect', 400);

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null },
      }),
      // Invalidate other sessions; keep the current one.
      this.prisma.session.updateMany({
        where: { userId: user.id, id: { not: auth.sessionId }, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.recordAuth(auth, {
      action: 'UPDATE',
      entityType: 'User',
      entityId: user.id,
      reason: 'Password changed by user',
    });
    return { changed: true };
  }

  async listSessions(auth: AuthContext) {
    const sessions = await this.prisma.session.findMany({
      where: { userId: auth.userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
        activeStoreId: true,
      },
    });
    return sessions.map((session) => ({ ...session, isCurrent: session.id === auth.sessionId }));
  }

  async revokeSession(auth: AuthContext, sessionId: string): Promise<{ revoked: true }> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId: auth.userId },
    });
    if (!session) throw Errors.notFound('Session');
    await this.prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    await this.audit.recordAuth(auth, {
      action: 'DELETE',
      entityType: 'Session',
      entityId: session.id,
    });
    return { revoked: true };
  }

  /** Used by seed/diagnostics only; never exposed as an unauthenticated endpoint. */
  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }
}
