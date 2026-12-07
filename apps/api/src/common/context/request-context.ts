import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextData {
  requestId: string;
  ip?: string;
  userAgent?: string;
  userId?: string;
  storeId?: string;
}

/**
 * Per-request metadata available to services (audit, logging) without passing
 * the HTTP request through every layer.
 */
export const requestContext = new AsyncLocalStorage<RequestContextData>();

export function currentRequestContext(): RequestContextData | undefined {
  return requestContext.getStore();
}
