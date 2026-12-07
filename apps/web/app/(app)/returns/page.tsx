'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PackageOpen, Plus, RotateCcw, Search } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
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
  Select,
  StatusBadge,
  TableSkeleton,
  Textarea,
} from '@/components/ui';
import { formatDate, formatMoney, titleCase } from '@/lib/utils';

interface ReturnRow {
  id: string;
  reference: string;
  status: string;
  reason: string;
  source: string;
  createdAt: string;
  expectedAt: string | null;
  order: { id: string; orderNumber: string; customerName: string; customerPhone?: string; totalAmount?: string };
  items: Array<{ id: string; expectedQty: number; receivedQty: number; acceptedQty: number; rejectedQty: number; damagedQty: number; condition: string | null; variant: { sku: string; product: { name: string } } }>;
  inspections: Array<{ id: string; inspectedAt: string; acceptedQty: number; rejectedQty: number; damagedQty: number; notes: string | null }>;
}

interface OrderOption {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  status: string;
  totalAmount: string;
}

interface OrderItem {
  id: string;
  productName: string;
  variantSku: string;
  quantity: number;
  returnedQty: number;
  unitPrice: string;
}

const REASONS = ['CUSTOMER_REFUSED', 'WRONG_SIZE', 'WRONG_ITEM', 'DAMAGED', 'NOT_AS_DESCRIBED', 'COURIER_RETURN', 'OTHER'];

export default function ReturnsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [page, setPage] = React.useState(1);
  const [status, setStatus] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [orderSearch, setOrderSearch] = React.useState('');
  const [orderId, setOrderId] = React.useState('');
  const [reason, setReason] = React.useState('CUSTOMER_REFUSED');
  const [source, setSource] = React.useState<'COURIER' | 'CUSTOMER' | 'OTHER'>('COURIER');
  const [notes, setNotes] = React.useState('');
  const [selectedItems, setSelectedItems] = React.useState<Record<string, number>>({});
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [receiveQty, setReceiveQty] = React.useState<Record<string, number>>({});
  const [inspectQty, setInspectQty] = React.useState<Record<string, number>>({});
  const [inspectDamaged, setInspectDamaged] = React.useState<Record<string, number>>({});

  const listQuery = useQuery({
    queryKey: ['returns', page, status, search],
    queryFn: () => api.page<ReturnRow>('/returns', { page, pageSize: 20, status: status || undefined, search: search || undefined }),
  });
  const detailQuery = useQuery({
    queryKey: ['return', detailId],
    queryFn: () => api.get<ReturnRow>(`/returns/${detailId}`),
    enabled: Boolean(detailId),
  });
  const eligibleOrders = useQuery({
    queryKey: ['return-orders', orderSearch],
    queryFn: () => api.page<OrderOption>('/orders', { search: orderSearch || undefined, pageSize: 8 }),
    enabled: createOpen,
  });
  const orderItems = useQuery({
    queryKey: ['return-order-items', orderId],
    queryFn: () => api.get<{ items: OrderItem[] }>(`/orders/${orderId}`),
    enabled: Boolean(orderId),
  });

  const invalidate = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['returns'] }),
      queryClient.invalidateQueries({ queryKey: ['return'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      queryClient.invalidateQueries({ queryKey: ['orders'] }),
      queryClient.invalidateQueries({ queryKey: ['exchanges'] }),
    ]);
  }, [queryClient]);

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/returns', {
        orderId,
        reason,
        source,
        notes: notes || undefined,
        items: Object.entries(selectedItems)
          .filter(([, qty]) => qty > 0)
          .map(([orderItemId, expectedQty]) => ({ orderItemId, expectedQty })),
      }),
    onSuccess: async () => {
      push('Return request created', 'success');
      setCreateOpen(false);
      setOrderId('');
      setSelectedItems({});
      setNotes('');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const action = useMutation({
    mutationFn: ({ id, path, body }: { id: string; path: string; body?: unknown }) => api.post(`/returns/${id}/${path}`, body as Record<string, unknown> | undefined),
    onSuccess: async (_, variables) => {
      push(`Return ${variables.path === 'cancel' ? 'cancelled' : 'updated'}`, 'success');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const receiveMutation = useMutation({
    mutationFn: () =>
      api.post(`/returns/${detailId}/receive`, {
        items: (detailQuery.data?.items ?? [])
          .filter((item) => item.receivedQty < item.expectedQty)
          .map((item) => ({ returnItemId: item.id, receivedQty: receiveQty[item.id] ?? item.expectedQty - item.receivedQty })),
        notes: 'Received from UI',
      }),
    onSuccess: async () => {
      push('Return received', 'success');
      setReceiveQty({});
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const inspectMutation = useMutation({
    mutationFn: () =>
      api.post(`/returns/${detailId}/inspect`, {
        items: (detailQuery.data?.items ?? [])
          .filter((item) => item.receivedQty > item.acceptedQty + item.rejectedQty)
          .map((item) => {
            const remaining = item.receivedQty - item.acceptedQty - item.rejectedQty;
            const accepted = Math.min(remaining, inspectQty[item.id] ?? remaining);
            const damaged = Math.min(accepted, inspectDamaged[item.id] ?? 0);
            return {
              returnItemId: item.id,
              acceptedQty: accepted - damaged,
              damagedQty: damaged,
              rejectedQty: remaining - accepted,
              condition: damaged > 0 ? 'DAMAGED' : accepted > 0 ? 'SELLABLE' : 'UNSELLABLE',
            };
          }),
      }),
    onSuccess: async () => {
      push('Inspection recorded', 'success');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const rows = listQuery.data?.items ?? [];
  const detail = detailQuery.data;

  return (
    <div>
      <PageHeader
        title="Returns"
        subtitle="Courier and customer returns, inspection and restocking"
        actions={
          can('return.manage') ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New return
            </Button>
          ) : null
        }
      />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Reference, order or phone…" className="pl-9" />
        </div>
        <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="sm:w-44">
          <option value="">All statuses</option>
          {['REQUESTED', 'EXPECTED', 'RECEIVED', 'INSPECTED', 'ACCEPTED', 'REJECTED', 'CLOSED', 'CANCELLED'].map((option) => (
            <option key={option} value={option}>{titleCase(option)}</option>
          ))}
        </Select>
      </div>

      <InlineError message={error} />

      <Card>
        {listQuery.isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState title="No returns" description="Record a return when goods come back from a courier or customer." icon={<RotateCcw className="h-5 w-5" />} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Reason</th>
                  <th className="hide-mobile">Source</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="cursor-pointer" onClick={() => setDetailId(row.id)}>
                    <td>
                      <p className="font-mono text-xs">{row.reference}</p>
                      <p className="text-[11px] text-muted-foreground">{formatDate(row.createdAt)}</p>
                    </td>
                    <td className="font-mono text-xs">{row.order.orderNumber}</td>
                    <td>{row.order.customerName}</td>
                    <td className="text-xs">{titleCase(row.reason)}</td>
                    <td className="hide-mobile text-xs">{titleCase(row.source)}</td>
                    <td><StatusBadge status={row.status} /></td>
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent title="New return" description="Only dispatched or delivered orders can be returned." className="max-w-2xl">
          <div className="space-y-3">
            <Field label="Find order" hint="Search by order number, customer name or phone">
              <Input value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="TSN-000123" />
            </Field>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {eligibleOrders.data?.items.map((order) => (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => {
                    setOrderId(order.id);
                    setSelectedItems({});
                  }}
                  className={`w-full rounded-lg border px-3 py-2 text-left text-xs ${orderId === order.id ? 'border-primary bg-primary/5' : 'hover:bg-accent'}`}
                >
                  <span className="font-mono">{order.orderNumber}</span> · {order.customerName} · {order.status.replaceAll('_', ' ').toLowerCase()} · {formatMoney(order.totalAmount)}
                </button>
              ))}
            </div>

            {orderId && orderItems.data ? (
              <div className="rounded-xl border p-3">
                <p className="mb-2 text-xs font-semibold">Return items</p>
                {orderItems.data.items.map((item) => {
                  const returnable = item.quantity - item.returnedQty;
                  return (
                    <div key={item.id} className="flex items-center justify-between gap-2 py-1 text-xs">
                      <span className="min-w-0 flex-1 truncate">
                        {item.productName} · <span className="font-mono">{item.variantSku}</span> · {returnable} returnable
                      </span>
                      <Input
                        type="number"
                        min={0}
                        max={returnable}
                        className="h-8 w-16"
                        value={selectedItems[item.id] ?? 0}
                        disabled={returnable === 0}
                        onChange={(event) =>
                          setSelectedItems((current) => ({
                            ...current,
                            [item.id]: Math.max(0, Math.min(returnable, Number(event.target.value) || 0)),
                          }))
                        }
                      />
                    </div>
                  );
                })}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Reason">
                <Select value={reason} onChange={(event) => setReason(event.target.value)}>
                  {REASONS.map((option) => (
                    <option key={option} value={option}>{titleCase(option)}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Source">
                <Select value={source} onChange={(event) => setSource(event.target.value as typeof source)}>
                  <option value="COURIER">Courier</option>
                  <option value="CUSTOMER">Customer</option>
                  <option value="OTHER">Other</option>
                </Select>
              </Field>
            </div>
            <Field label="Notes">
              <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button
                loading={createMutation.isPending}
                disabled={!orderId || Object.values(selectedItems).every((qty) => qty === 0)}
                onClick={() => createMutation.mutate()}
              >
                Create return
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent
          title={detail ? `${detail.reference} · ${detail.order.orderNumber}` : 'Return'}
          description={detail ? `${titleCase(detail.reason)} from ${titleCase(detail.source)} · ${detail.status}` : undefined}
          className="max-w-2xl"
        >
          {!detail ? (
            <TableSkeleton rows={4} cols={4} />
          ) : (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-xl border">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="text-right">Expected</th>
                      <th className="text-right">Received</th>
                      <th className="text-right">Accepted</th>
                      <th className="text-right">Rejected</th>
                      <th className="text-right">Damaged</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <p className="text-xs font-medium">{item.variant.product.name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">{item.variant.sku}</p>
                        </td>
                        <td className="num text-right">{item.expectedQty}</td>
                        <td className="num text-right">{item.receivedQty}</td>
                        <td className="num text-right">{item.acceptedQty}</td>
                        <td className="num text-right">{item.rejectedQty}</td>
                        <td className="num text-right">{item.damagedQty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {detail.status === 'REQUESTED' ? (
                <Button size="sm" variant="outline" onClick={() => action.mutate({ id: detail.id, path: 'expect' })}>
                  Mark expected
                </Button>
              ) : null}

              {['EXPECTED', 'REQUESTED'].includes(detail.status) ? (
                <div className="space-y-2 rounded-xl border p-3">
                  <p className="text-xs font-semibold">Receive goods</p>
                  {detail.items.map((item) => {
                    const remaining = item.expectedQty - item.receivedQty;
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 flex-1 truncate">{item.variant.product.name} · <span className="font-mono">{item.variant.sku}</span> (of {remaining})</span>
                        <Input
                          type="number"
                          min={0}
                          max={remaining}
                          className="h-8 w-16"
                          value={receiveQty[item.id] ?? Math.max(0, remaining)}
                          onChange={(event) => setReceiveQty((current) => ({ ...current, [item.id]: Math.max(0, Math.min(remaining, Number(event.target.value) || 0)) }))}
                        />
                      </div>
                    );
                  })}
                  <Button size="sm" loading={receiveMutation.isPending} onClick={() => receiveMutation.mutate()}>
                    <PackageOpen className="h-4 w-4" /> Receive
                  </Button>
                </div>
              ) : null}

              {detail.status === 'RECEIVED' ? (
                <div className="space-y-2 rounded-xl border p-3">
                  <p className="text-xs font-semibold">Inspect</p>
                  <p className="text-[11px] text-muted-foreground">Accepted units become sellable; damaged units stay out of available stock.</p>
                  {detail.items.map((item) => {
                    const remaining = item.receivedQty - item.acceptedQty - item.rejectedQty;
                    if (remaining <= 0) return null;
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 flex-1 truncate">{item.variant.product.name} · <span className="font-mono">{item.variant.sku}</span> ({remaining})</span>
                        <span className="text-[11px] text-muted-foreground">ok</span>
                        <Input type="number" min={0} max={remaining} className="h-8 w-14" value={inspectQty[item.id] ?? remaining} onChange={(event) => setInspectQty((current) => ({ ...current, [item.id]: Math.max(0, Math.min(remaining, Number(event.target.value) || 0)) }))} />
                        <span className="text-[11px] text-muted-foreground">dmg</span>
                        <Input type="number" min={0} max={remaining} className="h-8 w-14" value={inspectDamaged[item.id] ?? 0} onChange={(event) => setInspectDamaged((current) => ({ ...current, [item.id]: Math.max(0, Math.min(remaining, Number(event.target.value) || 0)) }))} />
                      </div>
                    );
                  })}
                  <Button size="sm" loading={inspectMutation.isPending} disabled={!can('return.inspect')} onClick={() => inspectMutation.mutate()}>
                    Record inspection
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Order total {formatMoney(detail.order.totalAmount)}</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => { setDetailId(null); window.location.href = `/exchanges?returnId=${detail.id}`; }}>
                    Create exchange
                  </Button>
                  {['REQUESTED', 'EXPECTED'].includes(detail.status) ? (
                    <Button size="sm" variant="destructive" loading={action.isPending} onClick={() => action.mutate({ id: detail.id, path: 'cancel', body: { reason: 'Cancelled from UI' } })}>
                      Cancel return
                    </Button>
                  ) : null}
                </div>
              </div>

              {detail.inspections.length ? (
                <div>
                  <p className="mb-1 text-xs font-semibold">Inspection history</p>
                  {detail.inspections.map((inspection) => (
                    <p key={inspection.id} className="text-[11px] text-muted-foreground">
                      {formatDate(inspection.inspectedAt, true)} · accepted {inspection.acceptedQty}, rejected {inspection.rejectedQty}, damaged {inspection.damagedQty}
                    </p>
                  ))}
                </div>
              ) : null}
              <InlineError message={error} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
