'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FolderTree, Plus, Tags } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  EmptyState,
  Field,
  Input,
  InlineError,
  PageHeader,
  Select,
  TableSkeleton,
  Tabs,
  Textarea,
} from '@/components/ui';

interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  parentName: string | null;
  isActive: boolean;
  sortOrder: number;
  productCount: number;
  childCount: number;
}

interface Brand {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  productCount: number;
}

interface AttributeValue {
  id: string;
  value: string;
  code: string | null;
  sortOrder: number;
  isActive: boolean;
  variantCount: number;
}

interface Attribute {
  id: string;
  name: string;
  code: string;
  type: string;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
  values: AttributeValue[];
}

export default function CatalogPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [tab, setTab] = React.useState('categories');
  const [error, setError] = React.useState<string | null>(null);

  const [categoryOpen, setCategoryOpen] = React.useState(false);
  const [editingCategory, setEditingCategory] = React.useState<Category | null>(null);
  const [categoryForm, setCategoryForm] = React.useState({ name: '', description: '', parentId: '', sortOrder: 0, isActive: true });

  const [brandOpen, setBrandOpen] = React.useState(false);
  const [editingBrand, setEditingBrand] = React.useState<Brand | null>(null);
  const [brandForm, setBrandForm] = React.useState({ name: '', isActive: true });

  const [attributeOpen, setAttributeOpen] = React.useState(false);
  const [editingAttribute, setEditingAttribute] = React.useState<Attribute | null>(null);
  const [attributeForm, setAttributeForm] = React.useState<{ name: string; code: string; sortOrder: number; isActive: boolean; values: Array<{ id?: string; value: string; sortOrder: number; isActive: boolean }> }>({
    name: '',
    code: '',
    sortOrder: 0,
    isActive: true,
    values: [{ value: '', sortOrder: 0, isActive: true }],
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories', 'all'],
    queryFn: () => api.get<Category[]>('/categories', { includeInactive: 'true' }),
    enabled: tab === 'categories',
  });
  const brandsQuery = useQuery({
    queryKey: ['brands', 'all'],
    queryFn: () => api.get<Brand[]>('/brands', { includeInactive: 'true' }),
    enabled: tab === 'brands',
  });
  const attributesQuery = useQuery({
    queryKey: ['attributes', 'all'],
    queryFn: () => api.get<Attribute[]>('/attributes', { includeInactive: 'true' }),
    enabled: tab === 'attributes',
  });

  const invalidate = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['categories'] }),
      queryClient.invalidateQueries({ queryKey: ['brands'] }),
      queryClient.invalidateQueries({ queryKey: ['attributes'] }),
    ]);
  }, [queryClient]);

  const saveCategory = useMutation({
    mutationFn: () =>
      editingCategory
        ? api.patch(`/categories/${editingCategory.id}`, {
            name: categoryForm.name,
            description: categoryForm.description || null,
            parentId: categoryForm.parentId || null,
            sortOrder: categoryForm.sortOrder,
            isActive: categoryForm.isActive,
          })
        : api.post('/categories', {
            name: categoryForm.name,
            description: categoryForm.description || undefined,
            parentId: categoryForm.parentId || null,
            sortOrder: categoryForm.sortOrder,
            isActive: categoryForm.isActive,
          }),
    onSuccess: async () => {
      push(editingCategory ? 'Category updated' : 'Category created', 'success');
      setCategoryOpen(false);
      setEditingCategory(null);
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const saveBrand = useMutation({
    mutationFn: () =>
      editingBrand
        ? api.patch(`/brands/${editingBrand.id}`, brandForm)
        : api.post('/brands', brandForm),
    onSuccess: async () => {
      push(editingBrand ? 'Brand updated' : 'Brand created', 'success');
      setBrandOpen(false);
      setEditingBrand(null);
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const saveAttribute = useMutation({
    mutationFn: () => {
      const values = attributeForm.values
        .filter((value) => value.value.trim())
        .map((value) => ({ ...value, value: value.value.trim() }));
      return editingAttribute
        ? api.patch(`/attributes/${editingAttribute.id}`, {
            name: attributeForm.name,
            sortOrder: attributeForm.sortOrder,
            isActive: attributeForm.isActive,
            values,
          })
        : api.post('/attributes', {
            name: attributeForm.name,
            code: attributeForm.code,
            sortOrder: attributeForm.sortOrder,
            values,
          });
    },
    onSuccess: async () => {
      push(editingAttribute ? 'Attribute updated' : 'Attribute created', 'success');
      setAttributeOpen(false);
      setEditingAttribute(null);
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const remove = useMutation({
    mutationFn: ({ kind, id }: { kind: 'categories' | 'brands' | 'attributes'; id: string }) => api.del(`/${kind}/${id}`),
    onSuccess: async () => {
      push('Removed', 'success');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  if (!can('product.view')) {
    return <p className="text-sm text-muted-foreground">You do not have permission to view the catalog.</p>;
  }

  const categories = categoriesQuery.data ?? [];
  const brands = brandsQuery.data ?? [];
  const attributes = attributesQuery.data ?? [];

  function openCategory(category?: Category) {
    setEditingCategory(category ?? null);
    setCategoryForm(
      category
        ? {
            name: category.name,
            description: category.description ?? '',
            parentId: category.parentId ?? '',
            sortOrder: category.sortOrder,
            isActive: category.isActive,
          }
        : { name: '', description: '', parentId: '', sortOrder: 0, isActive: true },
    );
    setError(null);
    setCategoryOpen(true);
  }

  function openBrand(brand?: Brand) {
    setEditingBrand(brand ?? null);
    setBrandForm(brand ? { name: brand.name, isActive: brand.isActive } : { name: '', isActive: true });
    setError(null);
    setBrandOpen(true);
  }

  function openAttribute(attribute?: Attribute) {
    setEditingAttribute(attribute ?? null);
    setAttributeForm(
      attribute
        ? {
            name: attribute.name,
            code: attribute.code,
            sortOrder: attribute.sortOrder,
            isActive: attribute.isActive,
            values: attribute.values.map((value) => ({ id: value.id, value: value.value, sortOrder: value.sortOrder, isActive: value.isActive })),
          }
        : { name: '', code: '', sortOrder: 0, isActive: true, values: [{ value: '', sortOrder: 0, isActive: true }] },
    );
    setError(null);
    setAttributeOpen(true);
  }

  return (
    <div>
      <PageHeader
        title="Catalog setup"
        subtitle="Categories, brands and variant attributes used by product entry"
        actions={
          <Link href="/products">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" /> Products
            </Button>
          </Link>
        }
      />

      <Tabs
        tabs={[
          { value: 'categories', label: 'Categories' },
          { value: 'brands', label: 'Brands' },
          { value: 'attributes', label: 'Attributes' },
        ]}
        value={tab}
        onChange={(value) => {
          setTab(value);
          setError(null);
        }}
      />
      <InlineError message={error} />

      {tab === 'categories' ? (
        <Card className="mt-3">
          <div className="flex items-center justify-between border-b p-3">
            <p className="text-sm font-medium">{categories.length} categories</p>
            {can('product.manage') ? (
              <Button size="sm" onClick={() => openCategory()}>
                <Plus className="h-4 w-4" /> New category
              </Button>
            ) : null}
          </div>
          {categoriesQuery.isLoading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : categories.length === 0 ? (
            <EmptyState title="No categories" description="Create a category before adding products." icon={<FolderTree className="h-5 w-5" />} />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Parent</th>
                    <th className="text-right">Products</th>
                    <th className="text-right">Children</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {categories.map((category) => (
                    <tr key={category.id}>
                      <td>
                        <p className="font-medium">{category.name}</p>
                        <p className="text-[11px] text-muted-foreground">/{category.slug}</p>
                      </td>
                      <td className="text-xs text-muted-foreground">{category.parentName ?? '—'}</td>
                      <td className="num text-right">{category.productCount}</td>
                      <td className="num text-right">{category.childCount}</td>
                      <td>
                        <Badge variant={category.isActive ? 'success' : 'muted'}>{category.isActive ? 'Active' : 'Inactive'}</Badge>
                      </td>
                      <td className="text-right">
                        {can('product.manage') ? (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="outline" onClick={() => openCategory(category)}>Edit</Button>
                            {category.productCount === 0 && category.childCount === 0 ? (
                              <Button size="sm" variant="ghost" onClick={() => remove.mutate({ kind: 'categories', id: category.id })}>Delete</Button>
                            ) : null}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'brands' ? (
        <Card className="mt-3">
          <div className="flex items-center justify-between border-b p-3">
            <p className="text-sm font-medium">{brands.length} brands</p>
            {can('product.manage') ? (
              <Button size="sm" onClick={() => openBrand()}>
                <Plus className="h-4 w-4" /> New brand
              </Button>
            ) : null}
          </div>
          {brandsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : brands.length === 0 ? (
            <EmptyState title="No brands" description="Brands are optional but useful for filtering." icon={<Tags className="h-5 w-5" />} />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Brand</th>
                    <th className="text-right">Products</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {brands.map((brand) => (
                    <tr key={brand.id}>
                      <td>
                        <p className="font-medium">{brand.name}</p>
                        <p className="text-[11px] text-muted-foreground">/{brand.slug}</p>
                      </td>
                      <td className="num text-right">{brand.productCount}</td>
                      <td>
                        <Badge variant={brand.isActive ? 'success' : 'muted'}>{brand.isActive ? 'Active' : 'Inactive'}</Badge>
                      </td>
                      <td className="text-right">
                        {can('product.manage') ? (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="outline" onClick={() => openBrand(brand)}>Edit</Button>
                            {brand.productCount === 0 ? (
                              <Button size="sm" variant="ghost" onClick={() => remove.mutate({ kind: 'brands', id: brand.id })}>Delete</Button>
                            ) : null}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'attributes' ? (
        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Attribute values are reused across products; SKUs are generated from the value order.</p>
            {can('product.manage') ? (
              <Button size="sm" onClick={() => openAttribute()}>
                <Plus className="h-4 w-4" /> New attribute
              </Button>
            ) : null}
          </div>
          {attributesQuery.isLoading ? (
            <Card><TableSkeleton rows={4} cols={3} /></Card>
          ) : attributes.length === 0 ? (
            <Card><EmptyState title="No attributes" description="Create Color and Size attributes before adding products." icon={<Tags className="h-5 w-5" />} /></Card>
          ) : (
            attributes.map((attribute) => (
              <Card key={attribute.id}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
                  <div>
                    <p className="font-medium">
                      {attribute.name} <span className="font-mono text-[11px] text-muted-foreground">{attribute.code}</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {attribute.values.length} values · used by {attribute.productCount} products
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={attribute.isActive ? 'success' : 'muted'}>{attribute.isActive ? 'Active' : 'Inactive'}</Badge>
                    {can('product.manage') ? <Button size="sm" variant="outline" onClick={() => openAttribute(attribute)}>Edit</Button> : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 p-3">
                  {attribute.values.map((value) => (
                    <Badge key={value.id} variant="outline">
                      {value.value}
                      {value.variantCount ? <span className="ml-1 text-muted-foreground">·{value.variantCount}</span> : null}
                    </Badge>
                  ))}
                </div>
              </Card>
            ))
          )}
        </div>
      ) : null}

      <Dialog open={categoryOpen} onOpenChange={setCategoryOpen}>
        <DialogContent title={editingCategory ? 'Edit category' : 'New category'}>
          <div className="space-y-3">
            <Field label="Name">
              <Input value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} />
            </Field>
            <Field label="Parent category">
              <Select value={categoryForm.parentId} onChange={(event) => setCategoryForm({ ...categoryForm, parentId: event.target.value })}>
                <option value="">No parent</option>
                {categories.filter((category) => category.id !== editingCategory?.id).map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Description">
              <Textarea value={categoryForm.description} onChange={(event) => setCategoryForm({ ...categoryForm, description: event.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sort order">
                <Input type="number" min={0} value={categoryForm.sortOrder} onChange={(event) => setCategoryForm({ ...categoryForm, sortOrder: Number(event.target.value) || 0 })} />
              </Field>
              <Field label="Active">
                <Select value={categoryForm.isActive ? 'yes' : 'no'} onChange={(event) => setCategoryForm({ ...categoryForm, isActive: event.target.value === 'yes' })}>
                  <option value="yes">Active</option>
                  <option value="no">Inactive</option>
                </Select>
              </Field>
            </div>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCategoryOpen(false)}>Cancel</Button>
              <Button loading={saveCategory.isPending} disabled={categoryForm.name.trim().length < 2} onClick={() => saveCategory.mutate()}>Save</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={brandOpen} onOpenChange={setBrandOpen}>
        <DialogContent title={editingBrand ? 'Edit brand' : 'New brand'}>
          <div className="space-y-3">
            <Field label="Name">
              <Input value={brandForm.name} onChange={(event) => setBrandForm({ ...brandForm, name: event.target.value })} />
            </Field>
            <Field label="Status">
              <Select value={brandForm.isActive ? 'yes' : 'no'} onChange={(event) => setBrandForm({ ...brandForm, isActive: event.target.value === 'yes' })}>
                <option value="yes">Active</option>
                <option value="no">Inactive</option>
              </Select>
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setBrandOpen(false)}>Cancel</Button>
              <Button loading={saveBrand.isPending} disabled={brandForm.name.trim().length < 2} onClick={() => saveBrand.mutate()}>Save</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={attributeOpen} onOpenChange={setAttributeOpen}>
        <DialogContent title={editingAttribute ? 'Edit attribute' : 'New attribute'} description="Values are ordered; variant SKUs use this order.">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name">
                <Input value={attributeForm.name} onChange={(event) => setAttributeForm({ ...attributeForm, name: event.target.value })} />
              </Field>
              <Field label="Code" hint="Immutable after creation">
                <Input
                  value={attributeForm.code}
                  disabled={Boolean(editingAttribute)}
                  placeholder="COLOR"
                  onChange={(event) => setAttributeForm({ ...attributeForm, code: event.target.value.toUpperCase() })}
                />
              </Field>
            </div>
            <Field label="Values">
              <div className="space-y-2">
                {attributeForm.values.map((value, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <Input
                      value={value.value}
                      placeholder="e.g. Black"
                      onChange={(event) =>
                        setAttributeForm((current) => ({
                          ...current,
                          values: current.values.map((entry, entryIndex) => (entryIndex === index ? { ...entry, value: event.target.value } : entry)),
                        }))
                      }
                    />
                    <Button
                      type="button"
                      size="iconSm"
                      variant="ghost"
                      disabled={attributeForm.values.length === 1}
                      onClick={() => setAttributeForm((current) => ({ ...current, values: current.values.filter((_, entryIndex) => entryIndex !== index) }))}
                    >
                      ×
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setAttributeForm((current) => ({
                      ...current,
                      values: [...current.values, { value: '', sortOrder: current.values.length, isActive: true }],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add value
                </Button>
              </div>
            </Field>
            <Field label="Status">
              <Select value={attributeForm.isActive ? 'yes' : 'no'} onChange={(event) => setAttributeForm({ ...attributeForm, isActive: event.target.value === 'yes' })}>
                <option value="yes">Active</option>
                <option value="no">Inactive</option>
              </Select>
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAttributeOpen(false)}>Cancel</Button>
              <Button
                loading={saveAttribute.isPending}
                disabled={attributeForm.name.trim().length < 1 || /^[A-Za-z]/.test(attributeForm.code) === false || attributeForm.values.every((value) => !value.value.trim())}
                onClick={() => saveAttribute.mutate()}
              >
                Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
