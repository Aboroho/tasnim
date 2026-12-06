'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ImagePlus, Sparkles, Trash2 } from 'lucide-react';
import { buildVariantSku } from '@tasnim/shared';
import { api, errorMessage, uploadFile } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Field,
  Input,
  InlineError,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui';
import { formatMoney } from '@/lib/utils';

interface Category { id: string; name: string }
interface Brand { id: string; name: string }
interface AttributeValue { id: string; value: string }
interface Attribute { id: string; name: string; values: AttributeValue[] }

interface Combination {
  attributeValueIds: string[];
  labels: string[];
}

function cartesian(groups: Array<{ attributeId: string; values: AttributeValue[] }>): Combination[] {
  if (!groups.length) return [];
  return groups.reduce<Combination[]>(
    (accumulator, group) => {
      if (!accumulator.length) {
        return group.values.map((value) => ({ attributeValueIds: [value.id], labels: [value.value] }));
      }
      return accumulator.flatMap((combo) =>
        group.values.map((value) => ({
          attributeValueIds: [...combo.attributeValueIds, value.id],
          labels: [...combo.labels, value.value],
        })),
      );
    },
    [],
  );
}

export default function NewProductPage() {
  const router = useRouter();
  const { can } = useAuth();
  const { push } = useToast();
  const [form, setForm] = React.useState({
    name: '',
    baseSku: '',
    categoryId: '',
    brandId: '',
    sellingPrice: '',
    discountPrice: '',
    description: '',
    status: 'DRAFT',
  });
  const [attributeIds, setAttributeIds] = React.useState<string[]>([]);
  const [valueSelection, setValueSelection] = React.useState<Record<string, string[]>>({});
  const [images, setImages] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [uploading, setUploading] = React.useState(false);

  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/categories'), staleTime: 300_000 });
  const brands = useQuery({ queryKey: ['brands'], queryFn: () => api.get<Brand[]>('/brands'), staleTime: 300_000 });
  const attributes = useQuery({ queryKey: ['attributes'], queryFn: () => api.get<Attribute[]>('/attributes'), staleTime: 300_000 });

  const selectedAttributes = (attributes.data ?? []).filter((attribute) => attributeIds.includes(attribute.id));
  const comboGroups = selectedAttributes
    .map((attribute) => ({
      attributeId: attribute.id,
      values: attribute.values.filter((value) => (valueSelection[attribute.id] ?? []).includes(value.id)),
    }))
    .filter((group) => group.values.length > 0);
  const combos = cartesian(comboGroups);
  const baseSku = form.baseSku.trim().toUpperCase();

  const mutation = useMutation({
    mutationFn: () =>
      api.post<{ id: string }>('/products', {
        name: form.name.trim(),
        baseSku,
        categoryId: form.categoryId,
        brandId: form.brandId || undefined,
        sellingPrice: form.sellingPrice,
        discountPrice: form.discountPrice || undefined,
        description: form.description.trim() || undefined,
        status: form.status,
        attributeIds,
        images: images.map((url, index) => ({ url, isPrimary: index === 0, sortOrder: index })),
        variants: combos.map((combo) => ({ attributeValueIds: combo.attributeValueIds })),
      }),
    onSuccess: (product) => {
      push('Product created with generated variants', 'success');
      router.push(`/products/${product.id}`);
    },
    onError: (caught) => {
      const map: Record<string, string> = {};
      if (caught && typeof caught === 'object' && 'details' in caught && Array.isArray((caught as { details: unknown }).details)) {
        for (const entry of (caught as { details: Array<{ field?: string; messages?: string[] }> }).details) {
          if (entry.field && entry.messages?.[0]) map[entry.field] = entry.messages[0];
        }
      }
      setFieldErrors(map);
      setError(errorMessage(caught));
    },
  });

  if (!can('product.manage')) {
    return <p className="text-sm text-muted-foreground">You do not have permission to create products.</p>;
  }

  function toggleAttribute(attribute: Attribute) {
    setAttributeIds((current) =>
      current.includes(attribute.id) ? current.filter((id) => id !== attribute.id) : [...current, attribute.id],
    );
    setValueSelection((current) => {
      const copy = { ...current };
      if (copy[attribute.id]) delete copy[attribute.id];
      else copy[attribute.id] = attribute.values.map((value) => value.id);
      return copy;
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    if (!attributeIds.length) {
      setError('Choose at least one variant attribute');
      return;
    }
    if (!combos.length) {
      setError('Select at least one value for every chosen attribute');
      return;
    }
    mutation.mutate();
  }

  async function onImage(file: File | null) {
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadFile(file, 'PRODUCT');
      setImages((current) => [...current, uploaded.url]);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="New product"
        subtitle="Attributes generate every colour/size combination automatically"
        actions={
          <Link href="/products">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" /> Products
            </Button>
          </Link>
        }
      />

      <form onSubmit={submit} className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Basics</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Field label="Product name" error={fieldErrors.name} className="sm:col-span-2">
                <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
              </Field>
              <Field label="Base SKU" hint="Immutable once variants exist" error={fieldErrors.baseSku}>
                <Input
                  value={form.baseSku}
                  onChange={(event) => setForm({ ...form, baseSku: event.target.value.toUpperCase() })}
                  placeholder="HEEL-CLASSIC"
                  className="font-mono uppercase"
                  required
                />
              </Field>
              <Field label="Status">
                <Select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                  <option value="DRAFT">Draft</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </Select>
              </Field>
              <Field label="Category" error={fieldErrors.categoryId}>
                <Select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} required>
                  <option value="">Select category…</option>
                  {categories.data?.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Brand">
                <Select value={form.brandId} onChange={(event) => setForm({ ...form, brandId: event.target.value })}>
                  <option value="">No brand</option>
                  {brands.data?.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Selling price" error={fieldErrors.sellingPrice}>
                <Input
                  inputMode="decimal"
                  value={form.sellingPrice}
                  onChange={(event) => setForm({ ...form, sellingPrice: event.target.value })}
                  placeholder="1890.00"
                  required
                />
              </Field>
              <Field label="Discount price" hint="Optional, must be lower">
                <Input
                  inputMode="decimal"
                  value={form.discountPrice}
                  onChange={(event) => setForm({ ...form, discountPrice: event.target.value })}
                  placeholder="1690.00"
                />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Attributes & variants</CardTitle>
              <p className="text-xs text-muted-foreground">Select attributes, then the values you stock.</p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {attributes.data?.map((attribute) => (
                  <button
                    key={attribute.id}
                    type="button"
                    onClick={() => toggleAttribute(attribute)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                      attributeIds.includes(attribute.id)
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-accent'
                    }`}
                  >
                    {attribute.name}
                  </button>
                ))}
              </div>

              {selectedAttributes.map((attribute) => (
                <div key={attribute.id}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{attribute.name}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {attribute.values.map((value) => {
                      const checked = (valueSelection[attribute.id] ?? []).includes(value.id);
                      return (
                        <button
                          key={value.id}
                          type="button"
                          onClick={() =>
                            setValueSelection((current) => {
                              const list = current[attribute.id] ?? [];
                              return {
                                ...current,
                                [attribute.id]: checked ? list.filter((id) => id !== value.id) : [...list, value.id],
                              };
                            })
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs ${
                            checked ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent'
                          }`}
                        >
                          {value.value}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="rounded-xl bg-secondary/60 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold">
                  <Sparkles className="h-3.5 w-3.5" /> {combos.length} variant{combos.length === 1 ? '' : 's'} will be created
                </p>
                <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                  {combos.slice(0, 30).map((combo) => (
                    <p key={combo.attributeValueIds.join('|')} className="font-mono text-[11px] text-muted-foreground">
                      {buildVariantSku(baseSku || 'BASE-SKU', combo.labels)}
                    </p>
                  ))}
                  {combos.length > 30 ? <p className="text-[11px] text-muted-foreground">…and {combos.length - 30} more</p> : null}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Images</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {images.map((url, index) => (
                <div key={url} className="flex items-center gap-2 rounded-lg border px-2 py-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="h-10 w-10 rounded object-cover" />
                  <span className="flex-1 truncate text-xs text-muted-foreground">{index === 0 ? 'Primary image' : 'Image'}</span>
                  <button type="button" onClick={() => setImages((current) => current.filter((entry) => entry !== url))}>
                    <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                </div>
              ))}
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-6 text-xs text-muted-foreground hover:bg-accent/40">
                {uploading ? 'Uploading…' : <><ImagePlus className="h-4 w-4" /> Upload image</>}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => void onImage(event.target.files?.[0] ?? null)} />
              </label>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Preview</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Price</span>
                <span className="num font-semibold">{formatMoney(form.discountPrice || form.sellingPrice || '0')}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Variants</span>
                <Badge>{combos.length}</Badge>
              </div>
              <InlineError message={error} />
              <Button type="submit" className="w-full" size="lg" loading={mutation.isPending}>
                Create product
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                SKUs follow BASE-SKU-COLOR-SIZE and are never silently rewritten.
              </p>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}
