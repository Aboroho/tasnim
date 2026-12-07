import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto, SwitchStoreDto } from './dto/login.dto';
import { Public, SkipCsrf } from '../../common/decorators/public.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { CSRF_COOKIE, SESSION_COOKIE } from '../../common/guards/session-auth.guard';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  private cookieOptions(httpOnly: boolean, maxAge: number) {
    return {
      httpOnly,
      sameSite: 'lax' as const,
      secure: this.config.get<string>('COOKIE_SECURE') === 'true',
      path: '/',
      maxAge,
    };
  }

  @Public()
  @SkipCsrf()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in and start a session' })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(dto, {
      ip: request.ip,
      userAgent: request.get('user-agent'),
    });
    const sessionCookie = this.config.get<string>('SESSION_COOKIE_NAME') ?? SESSION_COOKIE;
    const ttlMs = Math.max(
      60_000,
      (result.expiresAt.getTime() - Date.now()) || SESSION_TTL_MS,
    );
    response.cookie(sessionCookie, result.sessionToken, this.cookieOptions(true, ttlMs));
    response.cookie(CSRF_COOKIE, result.csrfToken, this.cookieOptions(false, ttlMs));
    return {
      user: result.user,
      permissions: result.permissions,
      roles: result.roles,
      stores: result.stores,
      activeStoreId: result.activeStoreId,
      csrfToken: result.csrfToken,
      // Kept for non-browser clients; browsers must rely on the HttpOnly cookie.
      accessToken: result.sessionToken,
      expiresAt: result.expiresAt,
    };
  }

  @Post('logout')
  @HttpCode(200)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Revoke the current session' })
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.logout(auth.sessionId, auth);
    const sessionCookie = this.config.get<string>('SESSION_COOKIE_NAME') ?? SESSION_COOKIE;
    response.clearCookie(sessionCookie, { path: '/' });
    response.clearCookie(CSRF_COOKIE, { path: '/' });
    return result;
  }

  @Get('me')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Current user, permissions, stores and active store' })
  me(@CurrentAuth() auth: AuthContext) {
    return this.authService.me(auth);
  }

  @Post('switch-store')
  @RequirePermissions('store.switch')
  @HttpCode(200)
  @ApiOperation({ summary: 'Switch the active store (validated server side)' })
  switchStore(@CurrentAuth() auth: AuthContext, @Body() dto: SwitchStoreDto) {
    return this.authService.switchStore(auth, dto.storeId);
  }

  @Post('change-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Change the current user password' })
  changePassword(@CurrentAuth() auth: AuthContext, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(auth, dto);
  }

  @Get('sessions')
  @ApiOperation({ summary: 'List active sessions for the current user' })
  listSessions(@CurrentAuth() auth: AuthContext) {
    return this.authService.listSessions(auth);
  }

  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Revoke one of the current user sessions' })
  revokeSession(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.authService.revokeSession(auth, id);
  }
}
