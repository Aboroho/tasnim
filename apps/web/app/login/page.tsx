'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { api, ApiError, errorMessage, setActiveStoreId } from '@/lib/api';
import { Button, Card, CardContent, Field, Input, InlineError } from '@/components/ui';

interface LoginResponse {
  user: { id: string; name: string; email: string; mustChangePassword: boolean };
  permissions: string[];
  roles: string[];
  stores: Array<{ id: string; code: string; name: string; isDefault: boolean }>;
  activeStoreId: string | null;
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const settingsQuery = useQuery({
    queryKey: ['public-settings'],
    queryFn: () => api.get<Record<string, unknown>>('/settings/public'),
    retry: false,
  });
  const businessName = String(settingsQuery.data?.['business.name'] ?? 'Tasnim');

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.post<LoginResponse>('/auth/login', { email, password });
      let activeStoreId = result.activeStoreId;
      if (!activeStoreId && result.stores.length > 0) {
        const preferred = result.stores.find((store) => store.isDefault) ?? result.stores[0];
        const switched = await api.post<{ activeStoreId: string | null }>('/auth/switch-store', { storeId: preferred.id });
        activeStoreId = switched.activeStoreId;
      }
      setActiveStoreId(activeStoreId);
      const next = params.get('next');
      router.replace(next && next.startsWith('/') ? next : '/dashboard');
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldError('email')) {
        setError(caught.fieldError('email') ?? caught.message);
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-[#fbf7f4] via-background to-[#f7eef0]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{businessName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Business management for shoes &amp; bags</p>
        </div>

        <Card className="shadow-lg shadow-black/5">
          <CardContent className="pt-5">
            <form onSubmit={onSubmit} className="space-y-4">
              <Field label="Email" htmlFor="email">
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="admin@tasnim.local"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              <Field label="Password" htmlFor="password">
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              <InlineError message={error} />
              <Button type="submit" className="w-full" size="lg" loading={busy}>
                Sign in
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Staff accounts are created by an administrator. Forgot your password? Ask the business owner to reset it.
        </p>
      </div>
      <footer className="pb-5 text-center text-[11px] text-muted-foreground">
        Session-based access · all actions are audited
      </footer>
    </div>
  );
}


export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Loading…</div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}
