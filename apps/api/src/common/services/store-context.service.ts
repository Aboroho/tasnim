import { Injectable } from '@nestjs/common';
import { Errors } from '../errors/business.exception';
import type { AuthContext } from '../auth/auth.types';

/**
 * Resolves the authenticated active store for store-scoped operations.
 * The client header `x-store-id` is only used to detect stale context; it can
 * never grant access to a store the user is not assigned to.
 */
@Injectable()
export class StoreContextService {
  requireActiveStore(auth: AuthContext, requestedStoreId?: string): string {
    if (!auth.activeStoreId) throw Errors.storeRequired();
    if (!auth.stores.some((store) => store.id === auth.activeStoreId)) {
      throw Errors.storeForbidden();
    }
    if (requestedStoreId && requestedStoreId !== auth.activeStoreId) {
      throw Errors.storeMismatch();
    }
    return auth.activeStoreId;
  }

  /** Store id when one is selected; null for business-wide-only operations. */
  optionalActiveStore(auth: AuthContext): string | null {
    if (!auth.activeStoreId) return null;
    if (!auth.stores.some((store) => store.id === auth.activeStoreId)) throw Errors.storeForbidden();
    return auth.activeStoreId;
  }

  assertStoreAccess(auth: AuthContext, storeId: string): void {
    if (!auth.stores.some((store) => store.id === storeId)) throw Errors.storeForbidden();
  }
}
