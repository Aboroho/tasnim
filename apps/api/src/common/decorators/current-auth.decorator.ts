import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthContext } from '../auth/auth.types';

/** Injects the authenticated user + active store context. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const request = ctx.switchToHttp().getRequest();
    return request.auth as AuthContext;
  },
);
