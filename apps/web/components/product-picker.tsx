'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ImageIcon, Minus, Plus, Search, ShoppingBag, X } from 'lucide-react';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Badge, Button, EmptyState, Input, Spinner, TableSkeleton } from '@/components/ui';
import { cn, formatMoney } from '@/lib/utils';

export interface PickerVariant {
  variantId: string;
  sku: string;
  productName: string;
  baseSku: string;
  image: string | null;
  attributes: Array<{ name: string; value: string }>;
  available: number;
  price: string;
}

export function ProductPicker({
  open,
  onClose,
  onAdd,
  mode = 'stock',
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (variant: PickerVariant, quantity: number) => void;
  /** `stock` limits results to sellable on-hand stock; `catalog` includes zero-stock variants (purchasing). */
  mode?: 'stock' | 'catalog';
}) {
  const { me } = useAuth();
  const [search, setSearch] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [quantities, setQuantities] = React.useState<Record<string, number>>({});

  React.useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  React.useEffect(() => {
    if (!open) {
      setSearch('');
      setDebounced('');
      setQuantities({});
    }
  }, [open]);

  const query = useQuery({
    queryKey: ['picker', mode, me?.activeStoreId, debounced],
    queryFn: () =>
      api.page<PickerVariant>(
        mode === 'catalog' ? '/variants/search' : '/inventory',
        mode === 'catalog'
          ? { search: debounced || undefined, pageSize: 60 }
          : {
              search: debounced || undefined,
              inStockOnly: 'true',
              pageSize: 60,
              sortBy: 'updatedAt',
              sortDir: 'desc',
            },
      ),
    enabled: open && Boolean(me?.activeStoreId),
  });

  if (!open) return null;

  const rows = query.data?.items ?? [];

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-background">
      <div className="border-b bg-card">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Add products</p>
            <p className="text-[11px] text-muted-foreground">{mode === 'catalog' ? 'Whole catalog, including zero stock' : 'Live stock for the active store'}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-accent" aria-label="Close picker">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mx-auto w-full max-w-6xl px-4 pb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              placeholder="Search product, base SKU or variant SKU…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-11 pl-9"
            />
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl px-4 py-4">
          {query.isLoading ? (
            <TableSkeleton rows={6} cols={3} />
          ) : query.isError ? (
            <div className="py-10 text-center">
              <p className="text-sm text-muted-foreground">Could not load products.</p>
              <Button variant="outline" className="mt-2" onClick={() => query.refetch()}>
                Retry
              </Button>
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title="No sellable variants found"
              description="Only active variants with available stock in this store are shown. Receive a purchase or adjust stock first."
              icon={<ShoppingBag className="h-5 w-5" />}
            />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {rows.map((row) => {
                const quantity = quantities[row.variantId] ?? 1;
                const max = mode === 'catalog' ? 9999 : row.available;
                return (
                  <div key={row.variantId} className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
                    <div className="relative aspect-square bg-secondary">
                      {row.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={row.image} alt={row.productName} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-muted-foreground">
                          <ImageIcon className="h-8 w-8" />
                        </div>
                      )}
                      <Badge
                        variant={mode === 'catalog' ? 'muted' : row.available <= 3 ? 'warning' : 'success'}
                        className="absolute left-2 top-2 bg-white/95"
                      >
                        {mode === 'catalog' ? `${row.available} in stock` : `${row.available} available`}
                      </Badge>
                    </div>
                    <div className="flex flex-1 flex-col gap-2 p-3">
                      <div>
                        <p className="line-clamp-2 text-sm font-medium leading-snug">{row.productName}</p>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {row.attributes.map((attribute) => attribute.value).join(' / ')}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">{row.sku}</p>
                      </div>
                      <p className="num text-sm font-semibold text-primary">{formatMoney(row.price)}</p>
                      <div className="mt-auto flex items-center justify-between gap-2">
                        <div className="flex items-center rounded-lg border">
                          <button
                            type="button"
                            className="p-1.5 text-muted-foreground disabled:opacity-40"
                            disabled={quantity <= 1}
                            onClick={() =>
                              setQuantities((current) => ({ ...current, [row.variantId]: Math.max(1, quantity - 1) }))
                            }
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="num w-7 text-center text-xs">{quantity}</span>
                          <button
                            type="button"
                            className="p-1.5 text-muted-foreground disabled:opacity-40"
                            disabled={quantity >= max}
                            onClick={() =>
                              setQuantities((current) => ({ ...current, [row.variantId]: Math.min(max, quantity + 1) }))
                            }
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <Button
                          size="sm"
                          disabled={mode === 'stock' && max <= 0}
                          onClick={() => {
                            onAdd(row, quantity);
                            setQuantities((current) => ({ ...current, [row.variantId]: 1 }));
                          }}
                        >
                          Add
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="border-t bg-card px-4 py-3">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {query.isFetching ? (
              <span className="inline-flex items-center gap-2">
                <Spinner className="h-3 w-3" /> Updating
              </span>
            ) : (
              `${query.data?.meta.total ?? 0} ${mode === 'catalog' ? 'catalog' : 'sellable'} variants`
            )}
          </p>
          <Button onClick={onClose} variant="outline">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
