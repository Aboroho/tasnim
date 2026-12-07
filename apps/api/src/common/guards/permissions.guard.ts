import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { Errors } from '../errors/business.exception';
import type { AuthContext } from '../auth/auth.types';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requirements = this.reflector.getAllAndOverride<{ permissions: string[]; mode: 'all' | 'any' }>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requirements || requirements.permissions.length === 0) return true;

    const request = context.switchToHttp().getRequest();
    const auth = request.auth as AuthContext | undefined;
    if (!auth) throw Errors.unauthorized();

    const granted = new Set(auth.permissions);
    const allowed =
      requirements.mode === 'any'
        ? requirements.permissions.some((permission) => granted.has(permission))
        : requirements.permissions.every((permission) => granted.has(permission));

    if (!allowed) {
      throw Errors.forbidden(
        `Missing permission: ${requirements.permissions.filter((p) => !granted.has(p)).join(', ')}`,
      );
    }
    return true;
  }
}
