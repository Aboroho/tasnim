'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Factory, Plus, Search } from 'lucide-react';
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
  Pagination,
  StatusBadge,
  TableSkeleton,
  Textarea,
} from '@/components/ui';
import { formatDate, formatMoney } from '@/lib/utils';

interface SupplierRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  purchaseCount: number;
  createdAt: string;
}

interface SupplierDetail extends SupplierRow {
  purchases: Array<{ id: string; reference: string; purchaseDate: string; status: string; subtotal: string; additionalCostTotal: string; store: { name: string } }>;
}

const EMPTY = { name: '', phone: '', email: '', address: '', notes: '', isActive: true };

export default function SuppliersPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SupplierRow | null>(null);
  const [form, setForm] = React.useState(EMPTY);
  const [detailId, setDetailId] = React.useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['suppliers-page', page, search],
    queryFn: () => api.page<SupplierRow>('/suppliers', { page, pageSize: 20, search: search || undefined }),
  });
  const detailQuery = useQuery({
    queryKey: ['supplier', detailId],
    queryFn: () => api.get<SupplierDetail>(`/suppliers/${detailId}`),
    enabled: Boolean(detailId),
  });

  const save = useMutation({
    mutationFn: () =>
      editing
        ? api.patch(`/suppliers/${editing.id}`, {
            name: form.name,
            phone: form.phone || null,
            email: form.email || null,
            address: form.address || null,
            notes: form.notes || null,
            isActive: form.isActive,
          })
        : api.post('/suppliers', {
            name: form.name,
            phone: form.phone || undefined,
            email: form.email || undefined,
            address: form.address || undefined,
            notes: form.notes || undefined,
          }),
    onSuccess: async () => {
      push(editing ? 'Supplier updated' : 'Supplier created', 'success');
      setEditOpen(false);
      setEditing(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['suppliers-page'] }),
        queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
        queryClient.invalidateQueries({ queryKey: ['supplier'] }),
      ]);
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  function openEdit(supplier?: SupplierDetail) {
    setEditing(supplier ?? null);
    setForm(
      supplier
        ? { name: supplier.name, phone: supplier.phone ?? '', email: supplier.email ?? '', address: supplier.address ?? '', notes: supplier.notes ?? '', isActive: supplier.isActive }
        : EMPTY,
    );
    setError(null);
    setEditOpen(true);
  }

  const rows = listQuery.data?.items ?? [];
  const detail = detailQuery.data;

  return (
    <div>
      <PageHeader
        title="Suppliers"
        subtitle="Purchase sources and their history"
        actions={
          can('purchase.manage') ? (
            <Button size="sm" onClick={() => openEdit()}>
              <Plus className="h-4 w-4" /> New supplier
            </Button>
          ) : null
        }
      />

      <div className="relative mb-3 max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Name, phone or email…"
          className="pl-9"
        />
      </div>

      <InlineError message={error} />

      <Card>
        {listQuery.isLoading ? (
          <TableSkeleton rows={5} cols={4} />
        ) : rows.length === 0 ? (
          <EmptyState title="No suppliers" description="Add a supplier before recording a purchase." icon={<Factory className="h-5 w-5" />} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Contact</th>
                  <th className="hide-mobile">Address</th>
                  <th className="text-right">Purchases</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="cursor-pointer" onClick={() => setDetailId(row.id)}>
                    <td>
                      <p className="font-medium">{row.name}</p>
                      <p className="text-[11px] text-muted-foreground">Since {formatDate(row.createdAt)}</p>
                    </td>
                    <td className="text-xs">
                      <p>{row.phone ?? '—'}</p>
                      <p className="text-muted-foreground">{row.email ?? ''}</p>
                    </td>
                    <td className="hide-mobile max-w-[240px] truncate text-xs text-muted-foreground">{row.address ?? '—'}</td>
                    <td className="num text-right">{row.purchaseCount}</td>
                    <td>
                      <Badge variant={row.isActive ? 'success' : 'muted'}>{row.isActive ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    <td className="text-right">
                      <Button size="sm" variant="outline" onClick={(event) => { event.stopPropagation(); setDetailId(row.id); }}>
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {listQuery.data ? (
          <Pagination page={listQuery.data.meta.page} totalPages={listQuery.data.meta.totalPages} total={listQuery.data.meta.total} onChange={setPage} />
        ) : null}
      </Card>

      <Dialog open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent title={detail ? detail.name : 'Supplier'} description={detail?.phone ?? undefined} className="max-w-2xl">
          {!detail ? (
            <TableSkeleton rows={4} cols={2} />
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-muted-foreground">Email</p>
                  <p>{detail.email ?? '—'}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Address</p>
                  <p>{detail.address ?? '—'}</p>
                </div>
              </div>
              {detail.notes ? <p className="rounded-xl bg-secondary/60 p-2 text-xs">{detail.notes}</p> : null}
              <div>
                <p className="mb-1 text-xs font-semibold">Recent purchases</p>
                {detail.purchases.length ? (
                  detail.purchases.map((purchase) => (
                    <div key={purchase.id} className="flex items-center justify-between border-t py-1.5 text-xs">
                      <span>
                        <span className="font-mono">{purchase.reference}</span> · {formatDate(purchase.purchaseDate)}
                      </span>
                      <span className="flex items-center gap-2">
                        <StatusBadge status={purchase.status} />
                        <span className="num">{formatMoney(purchase.subtotal)}</span>
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-muted-foreground">No purchases yet.</p>
                )}
              </div>
              {can('purchase.manage') ? (
                <div className="flex justify-end">
                  <Button size="sm" variant="outline" onClick={() => openEdit(detail)}>Edit supplier</Button>
                </div>
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent title={editing ? 'Edit supplier' : 'New supplier'}>
          <div className="space-y-3">
            <Field label="Name">
              <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Phone">
                <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
              </Field>
              <Field label="Email">
                <Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
              </Field>
            </div>
            <Field label="Address">
              <Textarea value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
            </Field>
            <Field label="Notes">
              <Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </Field>
            {editing ? (
              <Field label="Status">
                <select
                  className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                  value={form.isActive ? 'active' : 'inactive'}
                  onChange={(event) => setForm({ ...form, isActive: event.target.value === 'active' })}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </Field>
            ) : null}
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
              <Button loading={save.isPending} disabled={form.name.trim().length < 2} onClick={() => save.mutate()}>Save</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
