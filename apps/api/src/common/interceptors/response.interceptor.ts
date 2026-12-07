import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { currentRequestContext } from '../context/request-context';

interface PaginatedLike {
  __paginated: true;
  items: unknown[];
  meta: unknown;
}

function isPaginated(value: unknown): value is PaginatedLike {
  return Boolean(value && typeof value === 'object' && (value as PaginatedLike).__paginated === true);
}

/**
 * Consistent success envelope:
 *   { success: true, data, meta? }
 */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const requestId = currentRequestContext()?.requestId;
    return next.handle().pipe(
      map((result: unknown) => {
        if (isPaginated(result)) {
          return {
            success: true,
            data: result.items,
            meta: result.meta,
            ...(requestId ? { requestId } : {}),
          };
        }
        return {
          success: true,
          data: result ?? null,
          ...(requestId ? { requestId } : {}),
        };
      }),
    );
  }
}
