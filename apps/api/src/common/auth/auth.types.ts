export interface AuthStore {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
}

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  sessionId: string;
  activeStoreId: string | null;
  permissions: string[];
  roles: string[];
  stores: AuthStore[];
  /** True when the user can operate across all stores (business-wide reports). */
  businessWide: boolean;
  mustChangePassword: boolean;
}

export interface SessionRecord {
  id: string;
  csrfTokenHash: string;
}
