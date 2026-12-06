import { CanActivate, ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { requestContext } from '../context/request-context';
import { Errors } from '../errors/business.exception';
import { IS_PUBLIC_KEY, SKIP_CSRF_KEY } from '../decorators/public.decorator';
import type { AuthContext } from '../auth/auth.types';
import { addDays } from '../utils/date';

export const SESSION_COOKIE = 'tasnim_session';
export const CSRF_COOKIE = 'tasnim_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

interface LoadedSession {
  id: string;
  userId: string;
  tokenHash: string;
  csrfTokenHash: string;
  activeStoreId: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  lastUsedAt: Date;
}

/**
 * Authenticates the opaque session cookie (or a Bearer session token), loads
 * permissions and store assignments, enforces CSRF for cookie-authenticated
 * mutations, and exposes an AuthContext on the request.
 */
@Injectable()
export class SessionAuthGuard implements CanActivate {
  private readonly logger = new Logger(SessionAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<Request & { auth?: AuthContext }>();
    const token = this.extractToken(request);

    if (!token) {
      if (isPublic) return true;
      throw Errors.unauthorized();
    }

    const auth = await this.loadAuth(token);
    if (!auth) {
      if (isPublic) return true;
      throw Errors.unauthorized('Your session has expired. Sign in again.');
    }

    const usingCookie = !request.header('authorization')?.startsWith('Bearer ');
    if (!isPublic && usingCookie && !SAFE_METHODS.has(request.method)) {
      const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (!skipCsrf) this.assertCsrf(request);
    }

    request.auth = auth;
    const ctx = requestContext.getStore();
    if (ctx) {
      ctx.userId = auth.userId;
      ctx.storeId = auth.activeStoreId ?? undefined;
    }
    return true;
  }

  private extractToken(request: Request): string | null {
    const header = request.header('authorization');
    if (header?.startsWith('Bearer ')) return header.slice(7).trim() || null;
    const cookieName = this.config.get<string>('SESSION_COOKIE_NAME') ?? SESSION_COOKIE;
    const cookieToken = (request as Request & { cookies?: Record<string, string> }).cookies?.[cookieName];
    return cookieToken ?? null;
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private async loadAuth(token: string): Promise<AuthContext | null> {
    const tokenHash = this.hash(token);
    const session = (await this.prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
            stores: { include: { store: true } },
          },
        },
      },
    })) as unknown as
      | (LoadedSession & {
          user: {
            id: string;
            email: string;
            name: string;
            status: string;
            mustChangePassword: boolean;
            roles: Array<{
              role: {
                key: string;
                permissions: Array<{ permission: { key: string } }>;
              };
            }>;
            stores: Array<{ store: { id: string; code: string; name: string; status: string; isDefault?: boolean }; isDefault: boolean }>;
          };
        })
      | null;

    if (!session) return null;
    if (session.revokedAt) return null;
    if (session.expiresAt.getTime() < Date.now()) return null;
    if (session.user.status !== 'ACTIVE') return null;

    const permissions = Array.from(
      new Set(
        session.user.roles.flatMap((userRole) =>
          userRole.role.permissions.map((rolePermission) => rolePermission.permission.key),
        ),
      ),
    );
    const roles = session.user.roles.map((userRole) => userRole.role.key);
    if (roles.includes('ADMIN') && !permissions.includes('*')) permissions.push('*');

    const activeStores = session.user.stores.filter((entry) => entry.store.status === 'ACTIVE');
    const stores = activeStores.map((entry) => ({
      id: entry.store.id,
      code: entry.store.code,
      name: entry.store.name,
      isDefault: entry.isDefault,
    }));

    let activeStoreId = session.activeStoreId;
    if (activeStoreId && !stores.some((store) => store.id === activeStoreId)) {
      activeStoreId = null;
    }

    const ttlDays = Number(this.config.get<string>('SESSION_TTL_DAYS') ?? 7);
    const now = Date.now();
    if (now - session.lastUsedAt.getTime() > 5 * 60 * 1000) {
      void this.prisma.session
        .update({ where: { id: session.id }, data: { lastUsedAt: new Date() } })
        .catch((error) => this.logger.warn(`Session touch failed: ${String(error)}`));
    }
    const halfLife = (ttlDays * 24 * 60 * 60 * 1000) / 2;
    if (session.expiresAt.getTime() - now < halfLife) {
      void this.prisma.session
        .update({ where: { id: session.id }, data: { expiresAt: addDays(new Date(), ttlDays) } })
        .catch((error) => this.logger.warn(`Session refresh failed: ${String(error)}`));
    }

    return {
      userId: session.user.id,
      email: session.user.email,
      name: session.user.name,
      sessionId: session.id,
      activeStoreId,
      permissions,
      roles,
      stores,
      businessWide: permissions.includes('*') || permissions.includes('report.view_all'),
      mustChangePassword: session.user.mustChangePassword,
    };
  }

  private assertCsrf(request: Request): void {
    const cookies = (request as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const cookieToken = cookies[CSRF_COOKIE];
    const headerToken = request.header('x-csrf-token');
    if (!cookieToken || !headerToken || cookieToken.length !== headerToken.length) {
      throw Errors.forbidden('CSRF validation failed. Reload the page and try again.');
    }
    const a = Buffer.from(cookieToken);
    const b = Buffer.from(headerToken);
    if (!timingSafeEqual(a, b)) {
      throw Errors.forbidden('CSRF validation failed. Reload the page and try again.');
    }
  }
}
