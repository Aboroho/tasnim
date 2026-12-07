import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Business-rule failure with a stable machine-readable code.
 * The global exception filter renders it as:
 * { success: false, error: { code, message, details, requestId } }
 */
export class BusinessException extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

export const Errors = {
  unauthorized: (message = 'Authentication required') =>
    new BusinessException('UNAUTHENTICATED', message, HttpStatus.UNAUTHORIZED),
  forbidden: (message = 'You do not have permission to perform this action') =>
    new BusinessException('FORBIDDEN', message, HttpStatus.FORBIDDEN),
  notFound: (what: string) =>
    new BusinessException('NOT_FOUND', `${what} was not found`, HttpStatus.NOT_FOUND),
  conflict: (message: string, code = 'CONFLICT', details?: unknown) =>
    new BusinessException(code, message, HttpStatus.CONFLICT, details),
  validation: (message: string, details?: unknown, code = 'VALIDATION_ERROR') =>
    new BusinessException(code, message, HttpStatus.UNPROCESSABLE_ENTITY, details),
  storeRequired: () =>
    new BusinessException(
      'ACTIVE_STORE_REQUIRED',
      'Select an active store before performing this operation',
      HttpStatus.PRECONDITION_REQUIRED,
    ),
  storeMismatch: () =>
    new BusinessException(
      'STORE_CONTEXT_MISMATCH',
      'The request store context is stale. Refresh and try again.',
      HttpStatus.CONFLICT,
    ),
  storeForbidden: () =>
    new BusinessException('STORE_FORBIDDEN', 'You are not assigned to this store', HttpStatus.FORBIDDEN),
  insufficientStock: (details: unknown) =>
    new BusinessException(
      'INSUFFICIENT_STOCK',
      'Insufficient available stock for one or more items',
      HttpStatus.CONFLICT,
      details,
    ),
  invalidTransition: (message: string) =>
    new BusinessException('INVALID_STATUS_TRANSITION', message, HttpStatus.CONFLICT),
  rateLimited: (message = 'Too many requests') =>
    new BusinessException('RATE_LIMITED', message, HttpStatus.TOO_MANY_REQUESTS),
};
