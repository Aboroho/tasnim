'use client';
/* eslint-disable @next/next/no-img-element */

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ImageIcon, MoreHorizontal, Package, Plus, Search } from 'lucide-react';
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
interface ProductVariant {
  id: string;
  sku: string;
  status: string;
  effectivePrice: string;
  price: string | null;
  imageUrl: string | null;
  attributeValues: Array<{ attributeName: string; value: string }>;
  availableInActiveStore: number;
}
interface ProductDetail {
  variants: ProductVariant[];
}
interface Category { id: string; name: string }
interface Brand { id: string; name: string }

export default function ProductsPage() {
  const { me, can } = useAuth();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [brandId, setBrandId] = React.useState('');
  const [status, setStatus] = React.useState('');

  React.useEffect(() => {
    const timer = setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/categories'), staleTime: 300_000 });
  const brandsQuery = useQuery({ queryKey: ['brands'], queryFn: () => api.get<Brand[]>('/brands'), staleTime: 300_000 });
  const query = useQuery({
    queryKey: ['products', me?.activeStoreId, page, debounced, categoryId, brandId, status],
    queryFn: () => api.page<ProductRow>('/products', {
      page, pageSize: 20, search: debounced || undefined, categoryId: categoryId || undefined, brandId: brandId || undefined, status: status || undefined,
    }),
    enabled: Boolean(me?.activeStoreId),
  });
  const rows = query.data?.items ?? [];

  return (
    <div>
      <PageHeader
        title="Products"
        subtitle="Shared catalogue · products are the parent, variants are the sellable items"
        actions={<>
          <Link href="/catalog"><Button size="sm" variant="outline">Catalog setup</Button></Link>
          {can('product.manage') ? <Link href="/products/new"><Button size="sm"><Plus className="h-4 w-4" /> New product</Button></Link> : null}
        </>}
      />
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, base SKU or variant SKU…" className="pl-9" />
          </div>
          <Select value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setPage(1); }} className="sm:w-44">
            <option value="">All categories</option>
            {categoriesQuery.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </Select>
          <Select value={brandId} onChange={(event) => { setBrandId(event.target.value); setPage(1); }} className="sm:w-40">
            <option value="">All brands</option>
            {brandsQuery.data?.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
          </Select>
          <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="sm:w-36">
            <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="DRAFT">Draft</option><option value="INACTIVE">Inactive</option><option value="ARCHIVED">Archived</option>
          </Select>
        </div>
        {query.isLoading ? <TableSkeleton rows={6} cols={7} /> : rows.length === 0 ? (
          <EmptyState title="No products found" description="Add your first style with colours and sizes; variants and SKUs are generated automatically." icon={<Package className="h-5 w-5" />} action={can('product.manage') ? <Link href="/products/new"><Button size="sm">New product</Button></Link> : undefined} />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="data-table product-table">
                <thead><tr><th className="w-10"><span className="sr-only">Expand</span></th><th>Product</th><th>Base SKU</th><th className="text-right">Base price</th><th className="text-right">Discount</th><th>Variants</th><th>Category</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
                <tbody>{rows.map((product) => <ProductParentRow key={product.id} product={product} />)}</tbody>
              </table>
            </div>
            <div className="space-y-2 p-3 md:hidden">{rows.map((product) => <ProductParentRow key={product.id} product={product} mobile />)}</div>
          </>
        )}
        {query.data ? <Pagination page={query.data.meta.page} totalPages={query.data.meta.totalPages} total={query.data.meta.total} onChange={setPage} /> : null}
      </Card>
    </div>
  );
}

function ProductParentRow({ product, mobile = false }: { product: ProductRow; mobile?: boolean }) {
  const [expanded, setExpanded] = React.useState(false);
  const detail = useQuery({
    queryKey: ['product-variants', product.id],
    queryFn: () => api.get<ProductDetail>(`/products/${product.id}`),
    enabled: expanded,
    staleTime: 60_000,
  });
  const variants = detail.data?.variants ?? [];
  const toggle = () => setExpanded((open) => !open);
  const disclosure = <button type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${product.name}`} aria-expanded={expanded} onClick={toggle} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>;
  const actions = <details className="relative inline-block text-left"><summary aria-label={`Actions for ${product.name}`} className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"><MoreHorizontal className="h-4 w-4" /></summary><div className="absolute right-0 z-10 mt-1 w-40 rounded-xl border bg-card p-1 shadow-lg"><Link className="block rounded-lg px-3 py-2 text-sm hover:bg-accent" href={`/products/${product.id}`}>View and edit</Link></div></details>;
  const childContent = (
    <div className="variant-panel overflow-hidden">
      {detail.isLoading ? <div className="flex items-center gap-2 px-4 py-4 text-xs text-muted-foreground"><span className="loading-dot" /> Loading variants…</div> : detail.isError ? <div className="px-4 py-4 text-sm text-destructive">Could not load variants. Collapse and try again.</div> : variants.length === 0 ? <div className="px-4 py-4 text-sm text-muted-foreground">No variants have been created for this product.</div> : (
        <div className="divide-y divide-border/70">
          {variants.map((variant) => <div key={variant.id} className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-[minmax(180px,1.4fr)_minmax(120px,1fr)_110px_110px_100px] sm:items-center">
            <div className="flex min-w-0 items-center gap-3"><div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-background">{variant.imageUrl ? <img src={variant.imageUrl} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="m-2 h-5 w-5 text-muted-foreground" />}</div><div className="min-w-0"><p className="truncate font-medium">{variant.attributeValues.map((item) => item.value).join(' · ') || 'Default variant'}</p><p className="truncate font-mono text-xs text-muted-foreground">{variant.sku}</p></div></div>
            <div className="text-xs text-muted-foreground sm:text-sm">{variant.price ? 'Variant price override' : 'Uses product price'}</div>
            <div className="num sm:text-right">{formatMoney(variant.effectivePrice)}</div>
            <div className="sm:text-center"><Badge variant={variant.availableInActiveStore > 0 ? 'success' : 'muted'}>{variant.availableInActiveStore} available</Badge></div>
            <div className="flex items-center justify-between sm:justify-end"><StatusBadge status={variant.status} /><Link href={`/products/${product.id}`} className="ml-2 text-xs font-medium text-primary">Edit</Link></div>
          </div>)}
        </div>
      )}
    </div>
  );
  if (mobile) return <article className="overflow-hidden rounded-xl border bg-card shadow-sm"><div className="flex items-start gap-2 p-3">{disclosure}<div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-secondary">{product.primaryImage ? <img src={product.primaryImage} alt={product.name} className="h-full w-full object-cover" /> : <ImageIcon className="m-5 h-6 w-6 text-muted-foreground" />}</div><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><Link href={`/products/${product.id}`} className="font-medium leading-snug">{product.name}</Link><StatusBadge status={product.status} /></div><p className="mt-1 font-mono text-xs text-muted-foreground">{product.baseSku}</p><div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"><span className="num font-semibold">{formatMoney(product.discountPrice ?? product.sellingPrice)}</span><span>{product.variantCount} variants</span><Badge variant={product.stock.storeAvailable > 0 ? (product.stock.lowStock ? 'warning' : 'success') : 'muted'}>{product.stock.storeAvailable} available</Badge></div></div>{actions}</div>{expanded ? childContent : null}</article>;
  return <>
    <tr className="product-parent-row"><td>{disclosure}</td><td><div className="flex items-center gap-3"><div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-secondary">{product.primaryImage ? <img src={product.primaryImage} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="m-3 h-4 w-4 text-muted-foreground" />}</div><div className="min-w-0"><Link href={`/products/${product.id}`} className="block max-w-[280px] truncate font-medium hover:text-primary">{product.name}</Link>{product.brand ? <span className="text-xs text-muted-foreground">{product.brand.name}</span> : null}</div></div></td><td className="font-mono text-xs">{product.baseSku}</td><td className="num text-right">{formatMoney(product.sellingPrice)}</td><td className="num text-right">{product.discountPrice ? formatMoney(product.discountPrice) : '—'}</td><td>{product.variantCount}</td><td>{product.category.name}</td><td><StatusBadge status={product.status} /></td><td className="text-right">{actions}</td></tr>
    {expanded ? <tr><td colSpan={9} className="!p-0"><div className="border-y bg-secondary/35 pl-10">{childContent}</div></td></tr> : null}
  </>;
}
