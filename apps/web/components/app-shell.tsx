'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Boxes,
  ChevronDown,
  Command,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  Scale,
  ShoppingBag,
  ShoppingCart,
  Factory,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import { Button, Spinner } from '@/components/ui';
import { cn, initials } from '@/lib/utils';
import { errorMessage } from '@/lib/api';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permissions: string[];
  mobile?: boolean;
}
interface NavGroup { title: string; items: NavItem[] }

const NAV: NavGroup[] = [
  { title: 'Overview', items: [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, permissions: ['report.view'], mobile: true },
  ] },
  { title: 'Orders', items: [
    { href: '/orders/new', label: 'Create order', icon: Receipt, permissions: ['order.create'] },
    { href: '/orders', label: 'Order list', icon: ShoppingBag, permissions: ['order.view'], mobile: true },
  ] },
  { title: 'Catalog', items: [
    { href: '/products', label: 'Products', icon: Package, permissions: ['product.view'], mobile: true },
    { href: '/inventory', label: 'Inventory', icon: Boxes, permissions: ['inventory.view'], mobile: true },
    { href: '/inventory?tab=transfers', label: 'Store transfer', icon: ShoppingCart, permissions: ['inventory.view'] },
    { href: '/inventory?tab=balances', label: 'Adjustment', icon: Settings, permissions: ['inventory.adjust'] },
  ] },
  { title: 'Purchasing', items: [
    { href: '/purchases', label: 'Purchase list / add', icon: ShoppingCart, permissions: ['purchase.view'] },
    { href: '/suppliers', label: 'Suppliers', icon: Factory, permissions: ['purchase.view'] },
  ] },
  { title: 'People', items: [
    { href: '/customers', label: 'Customers', icon: Users, permissions: ['customer.view'] },
  ] },
  { title: 'Payments', items: [
    { href: '/settlements', label: 'Payment list', icon: Wallet, permissions: ['settlement.view'], mobile: true },
    { href: '/settlements#add-payment', label: 'Add payment ID', icon: CreditCard, permissions: ['settlement.fetch'] },
  ] },
  { title: 'Insight', items: [
    { href: '/reports', label: 'Reports', icon: BarChart3, permissions: ['report.view'] },
  ] },
  { title: 'Administration', items: [
    { href: '/accounting', label: 'Accounting', icon: Scale, permissions: ['accounting.view'] },
    { href: '/settings', label: 'System settings & users', icon: Settings, permissions: ['settings.view', 'user.view'] },
    { href: '/roles', label: 'Roles and access', icon: CreditCard, permissions: ['role.manage'] },
    { href: '/audit', label: 'System history', icon: Wallet, permissions: ['audit.view'] },
  ] },
];

function navVisible(item: NavItem, can: (permissions: string[]) => boolean) {
  return can(item.permissions);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ShellBody>{children}</ShellBody>
    </AuthProvider>
  );
}

function ShellBody({ children }: { children: React.ReactNode }) {
  const { me, loading, error, can, activeStore, switchStore, logout, switching, refetch } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner className="h-8 w-8 text-primary" />
      </div>
    );
  }

  if (error || !me) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-lg font-semibold">Could not load your session</p>
        <p className="max-w-md text-sm text-muted-foreground">{error ? errorMessage(error) : 'Please sign in again.'}</p>
        <div className="flex gap-2">
          <Button onClick={() => refetch()}>Retry</Button>
          <Button variant="outline" onClick={() => window.location.assign('/login')}>
            Sign in
          </Button>
        </div>
      </div>
    );
  }

  const visibleGroups = NAV.map((group) => ({ ...group, items: group.items.filter((item) => navVisible(item, can)) })).filter((group) => group.items.length > 0);
  const visibleNav = visibleGroups.flatMap((group) => group.items);
  const primaryMobile = visibleNav.filter((item) => item.mobile).slice(0, 4);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-5 pb-4 pt-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <ShoppingBag className="h-4 w-4" />
        </div>
        <div>
          <p className="text-sm font-semibold leading-tight">Tasnim</p>
          <p className="text-[11px] text-muted-foreground">Business Manager</p>
        </div>
      </div>
      <nav className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-3 pb-4" aria-label="Main navigation">
        {visibleGroups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">{group.title}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const itemPath = item.href.split(/[?#]/)[0];
                const active = pathname === itemPath || pathname.startsWith(`${itemPath}/`);
                const Icon = item.icon;
                return (
                  <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      const tab = new URL(item.href, window.location.origin).searchParams.get('tab');
                      if (tab) window.dispatchEvent(new CustomEvent('tasnim:inventory-tab', { detail: tab }));
                    }}
                    className={cn('flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors', active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
                    <Icon className="h-4 w-4 shrink-0" />{item.label}
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </nav>
      <div className="border-t p-3">
        <div className="flex items-center gap-2 rounded-xl bg-secondary/60 p-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
            {initials(me.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">{me.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{me.roles.join(', ') || 'Staff'}</p>
          </div>
          <button
            type="button"
            aria-label="Sign out"
            onClick={() => logout()}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-card hover:text-foreground"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r bg-card md:block">{sidebar}</aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-72 bg-card shadow-xl">
            <div className="flex justify-end p-2">
              <button type="button" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-accent">
                <X className="h-4 w-4" />
              </button>
            </div>
            {sidebar}
          </div>
        </div>
      ) : null}

      <div className="md:pl-60">
        <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
          <div className="flex h-14 items-center gap-2 px-4 sm:px-6">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-muted-foreground hover:bg-accent md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="hidden text-sm font-medium text-muted-foreground sm:inline">
                {activeStore ? activeStore.name : 'No store selected'}
              </span>
              <span className="text-xs text-muted-foreground sm:hidden">{activeStore?.code ?? 'No store'}</span>
            </div>

            <div className="relative">
              <select
                aria-label="Active store"
                value={me.activeStoreId ?? ''}
                disabled={switching || me.stores.length <= 1}
                onChange={(event) => {
                  if (event.target.value) void switchStore(event.target.value);
                }}
                className="h-9 max-w-[9.5rem] appearance-none rounded-lg border bg-card pl-3 pr-8 text-xs font-medium shadow-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-70 sm:max-w-none"
              >
                {me.stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.code}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            </div>

            <Link href="/orders/new" className="hidden sm:block">
              <Button size="sm" className="gap-1.5">
                <Receipt className="h-4 w-4" /> New order
              </Button>
            </Link>
          </div>
          {me.mustChangePassword ? (
            <div className="border-t bg-amber-50 px-4 py-2 text-xs text-amber-800">
              You are using a temporary password.{' '}
              <Link href="/settings" className="font-semibold underline">
                Change it now
              </Link>
              .
            </div>
          ) : null}
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-5 pb-24 sm:px-6 md:pb-8">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-md items-stretch justify-around">
          {primaryMobile.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-1 flex-col items-center gap-1 py-2 text-[10px] font-medium',
                  active ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                <Icon className="h-5 w-5" />
                {item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex flex-1 flex-col items-center gap-1 py-2 text-[10px] font-medium text-muted-foreground"
          >
            <Command className="h-5 w-5" />
            More
          </button>
        </div>
      </nav>
    </div>
  );
}
