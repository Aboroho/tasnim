'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PackageCheck, Plus, Search, Truck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
  Badge,
  Button,
  Card,
  CardContent,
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
import { formatDate, formatMoney } from '@/lib/utils';
import { ProductPicker, type PickerVariant } from '@/components/product-picker';

interface PurchaseRow {
  id: string;
  reference: string;
  status: string;
  purchaseDate: string;
  expectedDate: string | null;
  subtotal: string;
  additionalCostTotal: string;
  supplier: { id: string; name: string; phone: string | null };
  items?: Array<{ orderedQty: number; receivedQty: number }>;
}

interface PurchaseDetail extends PurchaseRow {
  notes: string | null;
  items: Array<{
    id: string;
    orderedQty: number;
    receivedQty: number;
    unitCost: string;
    lineTotal: string;
    variant: { id: string; sku: string; product: { name: string } };
  }>;
  additionalCosts: Array<{ id: string; type: string; description: string | null; amount: string; approved: boolean; allocationBasis: string; isInventoryCost?: boolean }>;
  receipts: Array<{ id: string; receivedAt: string; notes: string | null; items: Array<{ receivedQty: number; damagedQty: number; variant: { sku: string } }> }>;
}

interface Line {
  variantId: string;
  sku: string;
  name: string;
  quantity: number;
  unitCost: string;
}

export default function PurchasesPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [pickOpen, setPickOpen] = React.useState(false);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [supplierId, setSupplierId] = React.useState('');
  const [purchaseDate, setPurchaseDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = React.useState('');
  const [lines, setLines] = React.useState<Line[]>([]);
  const [receiveQty, setReceiveQty] = React.useState<Record<string, number>>({});
  const [costForm, setCostForm] = React.useState({ type: 'FREIGHT', description: '', amount: '', allocationBasis: 'EXTENDED_VALUE' });
  const [costOpen, setCostOpen] = React.useState(false);

  const listQuery = useQuery({
    queryKey: ['purchases', page, search, status],
    queryFn: () =>
      api.page<PurchaseRow>('/purchases', { page, pageSize: 20, search: search || undefined, status: status || undefined }),
  });
  const suppliersQuery = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api.page<{ id: string; name: string }>('/suppliers', { pageSize: 100, activeOnly: 'true' }),
  });
  const detailQuery = useQuery({
    queryKey: ['purchase', detailId],
    queryFn: () => api.get<PurchaseDetail>(`/purchases/${detailId}`),
    enabled: Boolean(detailId),
  });

  const invalidate = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['purchases'] }),
      queryClient.invalidateQueries({ queryKey: ['purchase'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  }, [queryClient]);

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/purchases', {
        supplierId,
        purchaseDate,
        notes: notes || undefined,
        items: lines.map((line) => ({ variantId: line.variantId, quantity: line.quantity, unitCost: line.unitCost })),
      }),
    onSuccess: async () => {
      push('Purchase draft created', 'success');
      setCreateOpen(false);
      setLines([]);
      setNotes('');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const action = useMutation({
    mutationFn: ({ id, path, body }: { id: string; path: string; body?: unknown }) => api.post(`/purchases/${id}/${path}`, body as Record<string, unknown> | undefined),
    onSuccess: async () => {
      push('Purchase updated', 'success');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const receiveMutation = useMutation({
    mutationFn: () =>
      api.post(`/purchases/${detailId}/receive`, {
        items: (detailQuery.data?.items ?? [])
          .filter((item) => item.orderedQty > item.receivedQty)
          .map((item) => ({
            purchaseItemId: item.id,
            receivedQty: receiveQty[item.id] ?? item.orderedQty - item.receivedQty,
            damagedQty: 0,
            rejectedQty: 0,
          })),
      }),
    onSuccess: async () => {
      push('Stock received', 'success');
      setReceiveQty({});
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const addCost = useMutation({
    mutationFn: () =>
      api.post(`/purchases/${detailId}/costs`, {
        type: costForm.type,
        description: costForm.description || undefined,
        amount: costForm.amount,
        allocationBasis: costForm.allocationBasis,
        isInventoryCost: true,
      }),
    onSuccess: async () => {
      push('Additional cost added', 'success');
      setCostOpen(false);
      setCostForm({ type: 'FREIGHT', description: '', amount: '', allocationBasis: 'EXTENDED_VALUE' });
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const approveCost = useMutation({
    mutationFn: ({ purchaseId, costId, approved }: { purchaseId: string; costId: string; approved: boolean }) =>
      api.patch(`/purchases/${purchaseId}/costs/${costId}/approval`, { approved }),
    onSuccess: async () => {
      push('Cost approval updated', 'success');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const detail = detailQuery.data;
  const rows = listQuery.data?.items ?? [];
  const createTotal = lines.reduce((sum, line) => sum + line.quantity * Number(line.unitCost || 0), 0);

  return (
    <div>
      <PageHeader
        title="Purchases"
        subtitle="Supplier orders, receipts and landed cost"
        actions={
          <>
            <Link href="/suppliers">
              <Button size="sm" variant="outline">Suppliers</Button>
            </Link>
            {can('purchase.manage') ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> New purchase
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Reference or supplier…"
            className="pl-9"
          />
        </div>
        <Select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          className="sm:w-48"
        >
          <option value="">All statuses</option>
          {['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'FULLY_RECEIVED', 'COMPLETED', 'CANCELLED'].map((option) => (
            <option key={option} value={option}>
              {option.replaceAll('_', ' ')}
            </option>
          ))}
        </Select>
      </div>

      <InlineError message={error} />

      <Card>
        {listQuery.isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState title="No purchases" description="Record a purchase to bring stock in at landed cost." icon={<Truck className="h-5 w-5" />} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Supplier</th>
                  <th>Date</th>
                  <th className="text-right">Subtotal</th>
                  <th className="text-right">Costs</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="cursor-pointer" onClick={() => setDetailId(row.id)}>
                    <td className="font-mono text-xs">{row.reference}</td>
                    <td>{row.supplier.name}</td>
                    <td className="text-xs text-muted-foreground">{formatDate(row.purchaseDate)}</td>
                    <td className="num text-right">{formatMoney(row.subtotal)}</td>
                    <td className="num text-right">{formatMoney(row.additionalCostTotal)}</td>
                    <td>
                      <StatusBadge status={row.status} />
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent title="New purchase" description="Draft first; confirm before receiving stock." className="max-w-2xl">
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Supplier">
                <Select value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
                  <option value="">Select supplier…</option>
                  {suppliersQuery.data?.items.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Purchase date">
                <Input type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} />
              </Field>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setPickOpen(true)}>
              <Plus className="h-4 w-4" /> Add product
            </Button>
            <div className="space-y-2">
              {lines.map((line) => (
                <div key={line.variantId} className="grid grid-cols-12 items-center gap-2 rounded-lg border p-2">
                  <div className="col-span-6 min-w-0">
                    <p className="truncate text-xs font-medium">{line.name}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{line.sku}</p>
                  </div>
                  <Input
                    type="number"
                    min={1}
                    className="col-span-2 h-8"
                    value={line.quantity}
                    onChange={(event) =>
                      setLines((current) =>
                        current.map((entry) => (entry.variantId === line.variantId ? { ...entry, quantity: Math.max(1, Number(event.target.value) || 1) } : entry)),
                      )
                    }
                  />
                  <Input
                    inputMode="decimal"
                    className="col-span-3 h-8"
                    placeholder="Unit cost"
                    value={line.unitCost}
                    onChange={(event) =>
                      setLines((current) => current.map((entry) => (entry.variantId === line.variantId ? { ...entry, unitCost: event.target.value } : entry)))
                    }
                  />
                  <Button size="iconSm" variant="ghost" className="col-span-1" onClick={() => setLines((current) => current.filter((entry) => entry.variantId !== line.variantId))}>
                    ×
                  </Button>
                </div>
              ))}
            </div>
            <Field label="Notes">
              <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Field>
            <p className="text-right text-sm">
              Subtotal <span className="num font-semibold">{formatMoney(createTotal)}</span>
            </p>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                loading={createMutation.isPending}
                disabled={!supplierId || lines.length === 0 || lines.some((line) => !/^\d+(\.\d{1,6})?$/.test(line.unitCost))}
                onClick={() => createMutation.mutate()}
              >
                Save draft
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent
          title={detail ? `${detail.reference} · ${detail.supplier.name}` : 'Purchase'}
          description={detail ? `${formatDate(detail.purchaseDate)} · ${detail.status.replaceAll('_', ' ').toLowerCase()}` : undefined}
          className="max-w-2xl"
        >
          {detailQuery.isLoading || !detail ? (
            <TableSkeleton rows={4} cols={4} />
          ) : (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-xl border">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="text-right">Ordered</th>
                      <th className="text-right">Received</th>
                      <th className="text-right">Unit cost</th>
                      <th className="text-right">Line total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <p className="text-xs font-medium">{item.variant.product.name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">{item.variant.sku}</p>
                        </td>
                        <td className="num text-right">{item.orderedQty}</td>
                        <td className="num text-right">{item.receivedQty}</td>
                        <td className="num text-right">{formatMoney(item.unitCost)}</td>
                        <td className="num text-right">{formatMoney(item.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <p className="text-xs font-semibold">Additional costs</p>
                  {can('purchase.receive') && !['COMPLETED', 'CANCELLED'].includes(detail.status) ? (
                    <Button size="sm" variant="outline" onClick={() => setCostOpen(true)}>
                      <Plus className="h-3.5 w-3.5" /> Add cost
                    </Button>
                  ) : null}
                </div>
                {detail.additionalCosts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No landed costs recorded.</p>
                ) : (
                  detail.additionalCosts.map((cost) => (
                    <div key={cost.id} className="flex items-center justify-between gap-2 border-t py-1 text-xs">
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {cost.type}
                        {cost.description ? ` · ${cost.description}` : ''} · {cost.allocationBasis}
                      </span>
                      <span className="num">{formatMoney(cost.amount)}</span>
                      <Badge variant={cost.approved ? 'success' : 'warning'}>{cost.approved ? 'Approved' : 'Pending'}</Badge>
                      {can('purchase.receive') && !['COMPLETED', 'CANCELLED'].includes(detail.status) ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={approveCost.isPending}
                          onClick={() => approveCost.mutate({ purchaseId: detail.id, costId: cost.id, approved: !cost.approved })}
                        >
                          {cost.approved ? 'Unapprove' : 'Approve'}
                        </Button>
                      ) : null}
                    </div>
                  ))
                )}
              </div>

              {['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED'].includes(detail.status) ? (
                <div className="space-y-2 rounded-xl border p-3">
                  <p className="text-xs font-semibold">Receive</p>
                  {detail.items
                    .filter((item) => item.orderedQty > item.receivedQty)
                    .map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 flex-1 truncate">
                          {item.variant.product.name} · <span className="font-mono">{item.variant.sku}</span>
                        </span>
                        <span className="text-muted-foreground">of {item.orderedQty - item.receivedQty}</span>
                        <Input
                          type="number"
                          min={0}
                          max={item.orderedQty - item.receivedQty}
                          className="h-8 w-16"
                          value={receiveQty[item.id] ?? item.orderedQty - item.receivedQty}
                          onChange={(event) =>
                            setReceiveQty((current) => ({
                              ...current,
                              [item.id]: Math.max(0, Math.min(item.orderedQty - item.receivedQty, Number(event.target.value) || 0)),
                            }))
                          }
                        />
                      </div>
                    ))}
                  <Button size="sm" loading={receiveMutation.isPending} disabled={!can('purchase.receive')} onClick={() => receiveMutation.mutate()}>
                    <PackageCheck className="h-4 w-4" /> Receive stock
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2">
                {detail.status === 'DRAFT' ? (
                  <Button size="sm" variant="outline" loading={action.isPending} onClick={() => action.mutate({ id: detail.id, path: 'confirm' })}>
                    Confirm
                  </Button>
                ) : null}
                {detail.status === 'FULLY_RECEIVED' ? (
                  <Button size="sm" variant="outline" loading={action.isPending} onClick={() => action.mutate({ id: detail.id, path: 'complete' })}>
                    Complete
                  </Button>
                ) : null}
                {['DRAFT', 'CONFIRMED'].includes(detail.status) ? (
                  <Button size="sm" variant="destructive" loading={action.isPending} onClick={() => action.mutate({ id: detail.id, path: 'cancel', body: { reason: 'Cancelled from UI' } })}>
                    Cancel purchase
                  </Button>
                ) : null}
              </div>

              {detail.receipts.length ? (
                <div>
                  <p className="mb-1 text-xs font-semibold">Receipts</p>
                  {detail.receipts.map((receipt) => (
                    <div key={receipt.id} className="border-t py-1 text-xs text-muted-foreground">
                      <p className="font-medium text-foreground">{formatDate(receipt.receivedAt, true)}</p>
                      <p>
                        {receipt.items.map((item) => `${item.variant.sku} +${item.receivedQty}${item.damagedQty ? ` (${item.damagedQty} damaged)` : ''}`).join(', ')}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
              <InlineError message={error} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={costOpen} onOpenChange={setCostOpen}>
        <DialogContent title="Add landed cost" description="Allocated across lines, then approved before receiving.">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <Select value={costForm.type} onChange={(event) => setCostForm({ ...costForm, type: event.target.value })}>
                  {['FREIGHT', 'CUSTOMS', 'PACKAGING', 'COURIER', 'OTHER'].map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Amount">
                <Input inputMode="decimal" value={costForm.amount} onChange={(event) => setCostForm({ ...costForm, amount: event.target.value })} placeholder="0.00" />
              </Field>
            </div>
            <Field label="Allocation basis">
              <Select value={costForm.allocationBasis} onChange={(event) => setCostForm({ ...costForm, allocationBasis: event.target.value })}>
                <option value="EXTENDED_VALUE">By extended value</option>
                <option value="QUANTITY">By quantity</option>
                <option value="EQUAL">Equally</option>
              </Select>
            </Field>
            <Field label="Description">
              <Input value={costForm.description} onChange={(event) => setCostForm({ ...costForm, description: event.target.value })} />
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCostOpen(false)}>Cancel</Button>
              <Button loading={addCost.isPending} disabled={!/^\d+(\.\d{1,2})?$/.test(costForm.amount)} onClick={() => addCost.mutate()}>
                Add cost
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ProductPicker
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        mode="catalog"
        onAdd={(variant: PickerVariant, quantity: number) => {
          setLines((current) => [...current, { variantId: variant.variantId, sku: variant.sku, name: variant.productName, quantity, unitCost: '' }]);
          setPickOpen(false);
        }}
      />
    </div>
  );
}
