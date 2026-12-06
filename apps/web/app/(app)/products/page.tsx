'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ImageIcon, Package, Plus, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui';
import { formatMoney } from '@/lib/utils';

interface ProductRow {
  id: string;
  name: string;
  baseSku: string;
  status: string;
  sellingPrice: string;
  discountPrice: string | null;
  category: { id: string; name: string };
  brand: { id: string; name: string } | null;
  primaryImage: string | null;
  variantCount: number;
  stock: { storeOnHand: number; storeAvailable: number; totalAvailable: number; lowStock: boolean };
}

interface Category {
  id: string;
  name: string;
}

export default function ProductsPage() {
  const { me, can } = useAuth();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [status, setStatus] = React.useState('');

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/categories'), staleTime: 300_000 });
  const query = useQuery({
    queryKey: ['products', me?.activeStoreId, page, debounced, categoryId, status],
    queryFn: () =>
      api.page<ProductRow>('/products', {
        page,
        pageSize: 20,
        search: debounced || undefined,
        categoryId: categoryId || undefined,
        status: status || undefined,
      }),
    enabled: Boolean(me?.activeStoreId),
  });

  const rows = query.data?.items ?? [];

  return (
    <div>
      <PageHeader
        title="Products"
        subtitle="Shared catalogue for both stores"
        actions={
          <>
            <Link href="/catalog">
              <Button size="sm" variant="outline">
                Catalog setup
              </Button>
            </Link>
            {can('product.manage') ? (
              <Link href="/products/new">
                <Button size="sm">
                  <Plus className="h-4 w-4" /> New product
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, base SKU or variant SKU…" className="pl-9" />
          </div>
          <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className="sm:w-44">
            <option value="">All categories</option>
            {categoriesQuery.data?.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Select value={status} onChange={(event) => setStatus(event.target.value)} className="sm:w-36">
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="DRAFT">Draft</option>
            <option value="INACTIVE">Inactive</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
        </div>

        {query.isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No products found"
            description="Add your first style with colours and sizes; variants and SKUs are generated automatically."
            icon={<Package className="h-5 w-5" />}
            action={
              can('product.manage') ? (
                <Link href="/products/new">
                  <Button size="sm">New product</Button>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((product) => (
              <Link
                key={product.id}
                href={`/products/${product.id}`}
                className="group flex gap-3 rounded-xl border bg-card p-3 transition-shadow hover:shadow-md"
              >
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-secondary">
                  {product.primaryImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={product.primaryImage} alt={product.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-muted-foreground">
                      <ImageIcon className="h-6 w-6" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 text-sm font-medium leading-snug">{product.name}</p>
                    <StatusBadge status={product.status} />
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{product.baseSku}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {product.category.name}
                    {product.brand ? ` · ${product.brand.name}` : ''}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="num text-sm font-semibold">{formatMoney(product.discountPrice ?? product.sellingPrice)}</span>
                    <Badge variant={product.stock.storeAvailable > 0 ? (product.stock.lowStock ? 'warning' : 'success') : 'muted'}>
                      {product.stock.storeAvailable} available
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">{product.variantCount} variants</p>
                </div>
              </Link>
            ))}
          </div>
        )}
        {query.data ? (
          <Pagination page={query.data.meta.page} totalPages={query.data.meta.totalPages} total={query.data.meta.total} onChange={setPage} />
        ) : null}
      </Card>
    </div>
  );
}
