'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowLeft, ImageIcon, Package, Pencil } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  Field,
  InlineError,
  Input,
  Select,
  PageHeader,
  StatusBadge,
} from '@/components/ui';
import { formatDate, formatMoney, titleCase } from '@/lib/utils';

interface ProductDetail {
  id: string;
  name: string;
  baseSku: string;
  description: string | null;
  status: string;
  sellingPrice: string;
  discountPrice: string | null;
  category: { id: string; name: string };
  brand: { id: string; name: string } | null;
  images: Array<{ id: string; url: string; isPrimary: boolean }>;
  attributes: Array<{ id: string; name: string; values: Array<{ id: string; value: string }> }>;
  variants: Array<{
    id: string;
    sku: string;
    barcode: string | null;
    purchaseCost: string | null;
    effectivePrice: string;
    status: string;
    attributeValues: Array<{ attributeName: string; value: string }>;
    balances: Array<{ storeId: string; storeCode: string; storeName: string; onHand: number; reserved: number; available: number; damaged: number; awaitingInspection: number; withCourier: number; inTransitOut: number }>;
    availableInActiveStore: number;
    orderItemCount: number;
  }>;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { can, me } = useAuth();
  const { push } = useToast();
  const [error, setError] = React.useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [variantEdit, setVariantEdit] = React.useState<ProductDetail['variants'][number] | null>(null);
  const [variantForm, setVariantForm] = React.useState({ price: '', purchaseCost: '', barcode: '', status: 'ACTIVE' });

  const query = useQuery({
    queryKey: ['product', params.id],
    queryFn: () => api.get<ProductDetail>(`/products/${params.id}`),
    enabled: Boolean(params.id),
  });

  const archiveMutation = useMutation({
    mutationFn: () => api.post(`/products/${params.id}/archive`, {}),
    onSuccess: async () => {
      push('Product archived', 'success');
      setArchiveOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['product', params.id] });
      await queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const updateVariant = useMutation({
    mutationFn: () =>
      api.patch(`/variants/${variantEdit!.id}`, {
        price: variantForm.price || null,
        purchaseCost: variantForm.purchaseCost || null,
        barcode: variantForm.barcode || null,
        status: variantForm.status,
      }),
    onSuccess: async () => {
      push('Variant updated', 'success');
      setVariantEdit(null);
      await queryClient.invalidateQueries({ queryKey: ['product', params.id] });
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  if (query.isLoading) return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
  if (query.isError || !query.data) {
    return (
      <Card className="p-6">
        <InlineError message={query.error ? errorMessage(query.error) : 'Product not found'} />
        <Link href="/products" className="mt-3 inline-block">
          <Button variant="outline">Back to products</Button>
        </Link>
      </Card>
    );
  }

  const product = query.data;
  const totalStock = product.variants.reduce((sum, variant) => sum + variant.balances.reduce((inner, balance) => inner + balance.onHand, 0), 0);

  return (
    <div>
      <PageHeader
        title={product.name}
        subtitle={`${product.baseSku} · ${product.category.name}${product.brand ? ` · ${product.brand.name}` : ''}`}
        actions={
          <>
            <Link href="/products">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-4 w-4" /> Products
              </Button>
            </Link>
            {can('product.archive') && product.status !== 'ARCHIVED' ? (
              <Button variant="outline" size="sm" onClick={() => setArchiveOpen(true)}>
                <Archive className="h-4 w-4" /> Archive
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Variants & stock</CardTitle>
              <div className="flex gap-2">
                <Badge>{product.variants.length} variants</Badge>
                <Badge variant={product.status === 'ACTIVE' ? 'success' : 'muted'}>
                  <StatusBadge status={product.status} />
                </Badge>
              </div>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Variant</th>
                    <th className="text-right">Price</th>
                    <th className="text-right">On hand</th>
                    <th className="text-right">Reserved</th>
                    <th className="text-right">Available</th>
                    <th className="hide-mobile text-right">With courier</th>
                    <th className="hide-mobile text-right">Damaged</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {product.variants.map((variant) => {
                    const balance = variant.balances.find((entry) => entry.storeId === me?.activeStoreId);
                    return (
                      <tr key={variant.id}>
                        <td>
                          <p className="font-mono text-xs">{variant.sku}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {variant.attributeValues.map((entry) => entry.value).join(' / ')}
                          </p>
                        </td>
                        <td className="num text-right">{formatMoney(variant.effectivePrice)}</td>
                        <td className="num text-right">{balance?.onHand ?? 0}</td>
                        <td className="num text-right">{balance?.reserved ?? 0}</td>
                        <td className="num text-right font-medium">{variant.availableInActiveStore}</td>
                        <td className="num text-right hide-mobile">{balance?.withCourier ?? 0}</td>
                        <td className="num text-right hide-mobile">{balance?.damaged ?? 0}</td>
                        <td className="text-right">
                          {can('product.manage') ? (
                            <Button
                              size="iconSm"
                              variant="ghost"
                              aria-label="Edit variant"
                              onClick={() => {
                                setVariantEdit(variant);
                                setVariantForm({
                                  price: variant.effectivePrice,
                                  purchaseCost: variant.purchaseCost ?? '',
                                  barcode: variant.barcode ?? '',
                                  status: variant.status,
                                });
                                setError(null);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
              <Detail label="Selling price" value={formatMoney(product.sellingPrice)} />
              <Detail label="Discount price" value={product.discountPrice ? formatMoney(product.discountPrice) : '—'} />
              <Detail label="Total on hand (all stores)" value={String(totalStock)} />
              <Detail label="Archived" value={product.archivedAt ? formatDate(product.archivedAt) : 'No'} />
              <Detail label="Created" value={formatDate(product.createdAt)} />
              <Detail label="Updated" value={formatDate(product.updatedAt)} />
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground">Description</p>
                <p className="mt-1 whitespace-pre-line text-sm">{product.description || 'No description'}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Images</CardTitle>
            </CardHeader>
            <CardContent>
              {product.images.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
                  <ImageIcon className="h-8 w-8" />
                  <p className="text-xs">No images uploaded</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {product.images.map((image) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={image.id} src={image.url} alt={product.name} className="aspect-square w-full rounded-lg object-cover" />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Attributes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {product.attributes.map((attribute) => (
                <div key={attribute.id}>
                  <p className="text-xs font-medium">{attribute.name}</p>
                  <p className="text-xs text-muted-foreground">{attribute.values.map((value) => value.value).join(', ')}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Link href={`/inventory?search=${encodeURIComponent(product.baseSku)}`}>
            <Button variant="outline" className="w-full">
              <Package className="h-4 w-4" /> View inventory
            </Button>
          </Link>
        </div>
      </div>

      <Dialog open={Boolean(variantEdit)} onOpenChange={(open) => !open && setVariantEdit(null)}>
        <DialogContent title="Edit variant" description={variantEdit?.sku}>
          <div className="space-y-3">
            <Field label="Selling price" hint="Overrides the product price for this variant">
              <Input inputMode="decimal" value={variantForm.price} onChange={(event) => setVariantForm({ ...variantForm, price: event.target.value })} />
            </Field>
            <Field label="Purchase cost" hint="Manually set only before any receiving; WAC normally owns cost">
              <Input inputMode="decimal" value={variantForm.purchaseCost} onChange={(event) => setVariantForm({ ...variantForm, purchaseCost: event.target.value })} />
            </Field>
            <Field label="Barcode">
              <Input value={variantForm.barcode} onChange={(event) => setVariantForm({ ...variantForm, barcode: event.target.value })} />
            </Field>
            <Field label="Status">
              <Select value={variantForm.status} onChange={(event) => setVariantForm({ ...variantForm, status: event.target.value })}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="ARCHIVED">Archived</option>
              </Select>
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setVariantEdit(null)}>Cancel</Button>
              <Button loading={updateVariant.isPending} onClick={() => updateVariant.mutate()}>Save variant</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <DialogContent title="Archive product?" description="Archived products stay in history and cannot be sold. This is not a delete.">
          <InlineError message={error} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setArchiveOpen(false)}>
              Keep active
            </Button>
            <Button variant="destructive" loading={archiveMutation.isPending} onClick={() => archiveMutation.mutate()}>
              Archive product
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium">{value}</p>
    </div>
  );
}
