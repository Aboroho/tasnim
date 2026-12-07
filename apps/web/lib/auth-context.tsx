'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, setActiveStoreId } from './api';

export interface AuthStore {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
}

export interface Me {
  userId: string;
  email: string;
  name: string;
  sessionId: string;
  activeStoreId: string | null;
  permissions: string[];
  roles: string[];
  stores: AuthStore[];
  businessWide: boolean;
  mustChangePassword: boolean;
}

interface AuthValue {
  me: Me | undefined;
  loading: boolean;
  error: Error | null;
  can: (permission: string | string[]) => boolean;
  activeStore: AuthStore | undefined;
  switchStore: (storeId: string) => Promise<void>;
  logout: () => Promise<void>;
  refetch: () => Promise<void>;
  switching: boolean;
}

const AuthContext = React.createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<Me>('/auth/me'),
    retry: false,
    staleTime: 60_000,
  });

  React.useEffect(() => {
    if (meQuery.data) setActiveStoreId(meQuery.data.activeStoreId);
  }, [meQuery.data]);

  const switchMutation = useMutation({
    mutationFn: (storeId: string) => api.post<Me>('/auth/switch-store', { storeId }),
    onSuccess: async (data) => {
      setActiveStoreId(data.activeStoreId);
      queryClient.setQueryData(['me'], data);
      await queryClient.invalidateQueries();
    },
  });

  const autoSelected = React.useRef(false);
  React.useEffect(() => {
    const me = meQuery.data;
    if (!me || me.activeStoreId || me.stores.length === 0 || autoSelected.current) return;
    autoSelected.current = true;
    const preferred = me.stores.find((store) => store.isDefault) ?? me.stores[0];
    switchMutation.mutate(preferred.id, {
      onError: () => {
        autoSelected.current = false;
      },
    });
    // switchMutation is stable enough for this one-shot selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meQuery.data]);

  const logoutMutation = useMutation({
    mutationFn: () => api.post('/auth/logout'),
    onSettled: () => {
      setActiveStoreId(null);
      queryClient.clear();
      window.location.assign('/login');
    },
  });

  const can = React.useCallback(
    (permission: string | string[]) => {
      const permissions = meQuery.data?.permissions ?? [];
      if (permissions.includes('*')) return true;
      const required = Array.isArray(permission) ? permission : [permission];
      return required.some((entry) => permissions.includes(entry));
    },
    [meQuery.data],
  );

  const activeStore = meQuery.data?.stores.find((store) => store.id === meQuery.data?.activeStoreId);

  const value: AuthValue = {
    me: meQuery.data,
    loading: meQuery.isLoading,
    error: (meQuery.error as Error) ?? null,
    can,
    activeStore,
    switching: switchMutation.isPending,
    switchStore: async (storeId) => {
      await switchMutation.mutateAsync(storeId);
    },
    logout: async () => {
      await logoutMutation.mutateAsync();
    },
    refetch: async () => {
      await meQuery.refetch();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = React.useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
