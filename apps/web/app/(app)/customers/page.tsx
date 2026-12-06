'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Phone, Plus, Search, Users } from 'lucide-react';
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

interface CustomerRow {
  id: string;
  name: string;
  phone: string;
  altPhone: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  orderCount: number;
  returnCount: number;
  createdAt: string;
}

interface CustomerDetail extends CustomerRow {
  orders: Array<{ id: string; orderNumber: string; orderDate: string; status: string; totalAmount: string; store: { name: string }; _count: { items: number } }>;
  returns: Array<{ id: string; reference: string; status: string; createdAt: string }>;
}

const EMPTY = { name: '', phone: '', altPhone: '', address: '', notes: '' };

export default function CustomersPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CustomerRow | null>(null);
  const [form, setForm] = React.useState(EMPTY);
  const [detailId, setDetailId] = React.useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['customers', page, search],
    queryFn: () => api.page<CustomerRow>('/customers', { page, pageSize: 20, search: search || undefined }),
  });
  const detailQuery = useQuery({
    queryKey: ['customer', detailId],
    queryFn: () => api.get<CustomerDetail>(`/customers/${detailId}`),
    enabled: Boolean(detailId),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editing
        ? api.patch(`/customers/${editing.id}`, {
            name: form.name,
            phone: form.phone,
            altPhone: form.altPhone || null,
            address: form.address || null,
            notes: form.notes || null,
          })
        : api.post('/customers', {
            name: form.name,
            phone: form.phone,
            altPhone: form.altPhone || undefined,
            address: form.address || undefined,
            notes: form.notes || undefined,
          }),
    onSuccess: async () => {
      push(editing ? 'Customer updated' : 'Customer created', 'success');
      setEditOpen(false);
      setEditing(null);
      setForm(EMPTY);
      await queryClient.invalidateQueries({ queryKey: ['customers'] });
      await queryClient.invalidateQueries({ queryKey: ['customer'] });
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const rows = listQuery.data?.items ?? [];
  const detail = detailQuery.data;

  function openEdit(customer?: CustomerDetail) {
    setEditing(customer ?? null);
    setForm(
      customer
        ? {
            name: customer.name,
            phone: customer.phone,
            altPhone: customer.altPhone ?? '',
            address: customer.address ?? '',
            notes: customer.notes ?? '',
          }
        : EMPTY,
    );
    setError(null);
    setEditOpen(true);
  }

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Repeat buyers and their order history"
        actions={
          can('customer.manage') ? (
            <Button size="sm" onClick={() => openEdit()}>
              <Plus className="h-4 w-4" /> New customer
            </Button>
          ) : null
        }
      />

      <div className="relative mb-3 max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Name or phone…" className="pl-9" />
      </div>

      <InlineError message={error} />

      <Card>
        {listQuery.isLoading ? (
          <TableSkeleton rows={6} cols={4} />
        ) : rows.length === 0 ? (
          <EmptyState title="No customers" description="Customers are created automatically with orders, or add one here." icon={<Users className="h-5 w-5" />} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th className="hide-mobile">Address</th>
                  <th className="text-right">Orders</th>
                  <th className="text-right">Returns</th>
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
                    <td>
                      <a href={`tel:${row.phone}`} className="flex items-center gap-1 text-xs hover:text-primary" onClick={(event) => event.stopPropagation()}>
                        <Phone className="h-3 w-3" /> {row.phone}
                      </a>
                    </td>
                    <td className="hide-mobile max-w-[240px] truncate text-xs text-muted-foreground">{row.address ?? '—'}</td>
                    <td className="num text-right">{row.orderCount}</td>
                    <td className="num text-right">{row.returnCount}</td>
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
        <DialogContent title={detail ? detail.name : 'Customer'} description={detail?.phone} className="max-w-2xl">
          {!detail ? (
            <TableSkeleton rows={4} cols={2} />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Info label="Phone" value={detail.phone} />
                <Info label="Alt phone" value={detail.altPhone ?? '—'} />
                <Info label="Address" value={detail.address ?? '—'} />
                <Info label="Orders / returns" value={`${detail.orderCount} / ${detail.returnCount}`} />
              </div>
              {detail.notes ? <p className="rounded-xl bg-secondary/60 p-2 text-xs">{detail.notes}</p> : null}

              <div>
                <p className="mb-1 text-xs font-semibold">Recent orders</p>
                {detail.orders.length ? (
                  detail.orders.map((order) => (
                    <Link
                      key={order.id}
                      href={`/orders/${order.id}`}
                      className="flex items-center justify-between border-t py-1.5 text-xs hover:text-primary"
                      onClick={() => setDetailId(null)}
                    >
                      <span>
                        <span className="font-mono">{order.orderNumber}</span> · {formatDate(order.orderDate)} · {order._count.items} items
                      </span>
                      <span className="flex items-center gap-2">
                        <StatusBadge status={order.status} />
                        <span className="num">{formatMoney(order.totalAmount)}</span>
                      </span>
                    </Link>
                  ))
                ) : (
                  <p className="text-xs text-muted-foreground">No orders in this store.</p>
                )}
              </div>

              {detail.returns.length ? (
                <div>
                  <p className="mb-1 text-xs font-semibold">Returns</p>
                  {detail.returns.map((record) => (
                    <p key={record.id} className="flex justify-between border-t py-1 text-xs">
                      <span className="font-mono">{record.reference}</span>
                      <StatusBadge status={record.status} />
                    </p>
                  ))}
                </div>
              ) : null}

              {can('customer.manage') ? (
                <div className="flex justify-end">
                  <Button size="sm" variant="outline" onClick={() => { setEditOpen(true); openEdit(detail); }}>
                    Edit customer
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent title={editing ? 'Edit customer' : 'New customer'}>
          <div className="space-y-3">
            <Field label="Name">
              <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Phone">
                <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="01712345678" />
              </Field>
              <Field label="Alt phone">
                <Input value={form.altPhone} onChange={(event) => setForm({ ...form, altPhone: event.target.value })} />
              </Field>
            </div>
            <Field label="Address">
              <Textarea value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
            </Field>
            <Field label="Notes">
              <Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
              <Button
                loading={saveMutation.isPending}
                disabled={form.name.trim().length < 2 || !/^(\+?88)?01[3-9]\d{8}$/.test(form.phone.replace(/\s/g, ''))}
                onClick={() => saveMutation.mutate()}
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

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className="text-xs">{value}</p>
    </div>
  );
}
