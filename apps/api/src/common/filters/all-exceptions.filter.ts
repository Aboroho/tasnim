import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { currentRequestContext } from '../context/request-context';
import { BusinessException } from '../errors/business.exception';

interface ErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = currentRequestContext()?.requestId;
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown;

    if (exception instanceof BusinessException) {
      status = exception.getStatus();
      const body = exception.getResponse() as { code: string; message: string; details?: unknown };
      code = body.code;
      message = body.message;
      details = body.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const payload = body as { message?: string | string[]; error?: string; code?: string };
        message = Array.isArray(payload.message) ? payload.message.join('; ') : payload.message ?? message;
        details = payload.message;
        code = payload.code ?? (status === 400 ? 'BAD_REQUEST' : 'HTTP_ERROR');
      }
      if (status === 401) code = 'UNAUTHENTICATED';
      if (status === 403) code = 'FORBIDDEN';
      if (status === 404) code = 'NOT_FOUND';
      if (status === 429) code = 'RATE_LIMITED';
      if (status === 400 && code === 'BAD_REQUEST') code = 'VALIDATION_ERROR';
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      ({ status, code, message } = this.mapPrismaError(exception));
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      code = 'DATABASE_VALIDATION_ERROR';
      message = 'The request could not be processed by the database layer';
    } else if (exception instanceof Prisma.PrismaClientInitializationError) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      code = 'DATABASE_UNAVAILABLE';
      message = 'The database is unavailable';
    }

    if (status >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(
        `[${requestId ?? 'no-request-id'}] ${code}: ${message}${stack ? `\n${stack}` : ''}`,
      );
    } else {
      this.logger.warn(`[${requestId ?? 'no-request-id'}] ${code}: ${message}`);
    }

    const body: ErrorBody = {
      success: false,
      error: {
        code,
        message,
        ...(details === undefined ? {} : { details }),
        ...(requestId ? { requestId } : {}),
      },
    };
    response.status(status).json(body);
  }

  private mapPrismaError(error: Prisma.PrismaClientKnownRequestError): {
    status: number;
    code: string;
    message: string;
  } {
    const target = Array.isArray(error.meta?.target)
      ? (error.meta.target as string[]).join(', ')
      : typeof error.meta?.target === 'string'
        ? error.meta.target
        : undefined;
    switch (error.code) {
      case 'P2002':
        return {
          status: HttpStatus.CONFLICT,
          code: 'DUPLICATE_VALUE',
          message: target ? `A record with this ${target} already exists` : 'Duplicate value',
        };
      case 'P2003':
        return {
          status: HttpStatus.CONFLICT,
          code: 'FOREIGN_KEY_VIOLATION',
          message: 'This record is referenced by other business data',
        };
      case 'P2025':
        return { status: HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Record not found' };
      case 'P2034':
        return {
          status: HttpStatus.CONFLICT,
          code: 'WRITE_CONFLICT',
          message: 'The record was modified concurrently. Please retry.',
        };
      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          code: 'DATABASE_ERROR',
          message: 'A database error occurred',
        };
    }
  }
}
