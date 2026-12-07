'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, Repeat } from 'lucide-react';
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
import { ProductPicker, type PickerVariant } from '@/components/product-picker';

interface ExchangeRow {
  id: string;
  reference: string;
  status: string;
  createdAt: string;
  return: { id: string; reference: string; status: string };
  originalOrder: { id: string; orderNumber: string; customerName: string; totalAmount: string };
  items: Array<{ id: string; quantity: number; unitPrice: string; variant: { id: string; sku: string; product: { name: string } } }>;
  replacementOrderId: string | null;
}

interface ReturnOption {
  id: string;
  reference: string;
  status: string;
  order: { orderNumber: string; customerName: string };
  items: Array<{ expectedQty: number; receivedQty: number; acceptedQty: number } >;
}

export default function ExchangesPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [page, setPage] = React.useState(1);
  const [status, setStatus] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [pickOpen, setPickOpen] = React.useState(false);
  const [returnId, setReturnId] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [replacements, setReplacements] = React.useState<Array<{ variantId: string; sku: string; name: string; quantity: number; unitPrice: string }>>([]);

  const listQuery = useQuery({
    queryKey: ['exchanges', page, status],
    queryFn: () => api.page<ExchangeRow>('/exchanges', { page, pageSize: 20, status: status || undefined }),
  });
  const returnsQuery = useQuery({
    queryKey: ['exchange-returns'],
    queryFn: () => api.page<ReturnOption>('/returns', { pageSize: 50, status: 'INSPECTED' }),
    enabled: createOpen,
  });

  const invalidate = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['exchanges'] }),
      queryClient.invalidateQueries({ queryKey: ['returns'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      queryClient.invalidateQueries({ queryKey: ['orders'] }),
    ]);
  }, [queryClient]);

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/exchanges', {
        returnId,
        notes: notes || undefined,
        replacements: replacements.map((line) => ({
          variantId: line.variantId,
          quantity: line.quantity,
          ...(line.unitPrice ? { unitPrice: line.unitPrice } : {}),
        })),
      }),
    onSuccess: async () => {
      push('Exchange created', 'success');
      setCreateOpen(false);
      setReturnId('');
      setReplacements([]);
      setNotes('');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const action = useMutation({
    mutationFn: ({ id, path, body }: { id: string; path: string; body?: unknown }) => api.post(`/exchanges/${id}/${path}`, body as Record<string, unknown> | undefined),
    onSuccess: async () => {
      push('Exchange updated', 'success');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const rows = listQuery.data?.items ?? [];
  const acceptedReturns = (returnsQuery.data?.items ?? []).filter((record) =>
    record.items.some((item) => item.acceptedQty > 0),
  );

  return (
    <div>
      <PageHeader
        title="Exchanges"
        subtitle="Replacement fulfilment for accepted returned goods"
        actions={
          can('exchange.manage') ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New exchange
            </Button>
          ) : null
        }
      />

      <div className="mb-3 flex justify-end">
        <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="w-44">
          <option value="">All statuses</option>
          {['PENDING', 'DISPATCHED', 'DELIVERED', 'COMPLETED', 'CANCELLED'].map((option) => (
            <option key={option} value={option}>{titleCase(option)}</option>
          ))}
        </Select>
      </div>

      <InlineError message={error} />

      <Card>
        {listQuery.isLoading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState title="No exchanges" description="Create an exchange from an inspected return to send a replacement." icon={<Repeat className="h-5 w-5" />} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Return</th>
                  <th>Original order</th>
                  <th>Items</th>
                  <th>Replacement</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <p className="font-mono text-xs">{row.reference}</p>
                      <p className="text-[11px] text-muted-foreground">{formatDate(row.createdAt)}</p>
                    </td>
                    <td className="font-mono text-xs">{row.return.reference}</td>
                    <td>
                      <p className="font-mono text-xs">{row.originalOrder.orderNumber}</p>
                      <p className="text-[11px] text-muted-foreground">{row.originalOrder.customerName}</p>
                    </td>
                    <td className="text-xs">
                      {row.items.map((item) => `${item.variant.sku} ×${item.quantity}`).join(', ')}
                    </td>
                    <td className="text-[11px] text-muted-foreground">
                      {row.replacementOrderId ? 'Order created' : 'Not dispatched'}
                    </td>
                    <td><StatusBadge status={row.status} /></td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="outline" loading={action.isPending} onClick={() => action.mutate({ id: row.id, path: 'sync-status' })}>
                          <RefreshCw className="h-3.5 w-3.5" /> Sync
                        </Button>
                        {['PENDING', 'DISPATCHED'].includes(row.status) ? (
                          <Button size="sm" variant="ghost" onClick={() => action.mutate({ id: row.id, path: 'cancel', body: { reason: 'Cancelled from UI' } })}>
                            Cancel
                          </Button>
                        ) : null}
                      </div>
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
        <DialogContent title="New exchange" description="A return must be inspected with accepted units before a replacement can be created." className="max-w-2xl">
          <div className="space-y-3">
            <Field label="Inspected return">
              <Select value={returnId} onChange={(event) => setReturnId(event.target.value)}>
                <option value="">Select return…</option>
                {acceptedReturns.map((record) => (
                  <option key={record.id} value={record.id}>
                    {record.reference} · {record.order.orderNumber} · {record.order.customerName}
                  </option>
                ))}
              </Select>
            </Field>
            {returnsQuery.isSuccess && acceptedReturns.length === 0 ? (
              <p className="text-xs text-muted-foreground">No inspected returns with accepted units. Inspect a received return first.</p>
            ) : null}

            <Button type="button" variant="outline" size="sm" onClick={() => setPickOpen(true)}>
              <Plus className="h-4 w-4" /> Add replacement items
            </Button>
            <div className="space-y-2">
              {replacements.map((line) => (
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
                      setReplacements((current) =>
                        current.map((entry) => (entry.variantId === line.variantId ? { ...entry, quantity: Math.max(1, Number(event.target.value) || 1) } : entry)),
                      )
                    }
                  />
                  <Input
                    inputMode="decimal"
                    className="col-span-3 h-8"
                    placeholder={formatMoney(line.unitPrice || '0')}
                    value={line.unitPrice}
                    onChange={(event) =>
                      setReplacements((current) => current.map((entry) => (entry.variantId === line.variantId ? { ...entry, unitPrice: event.target.value } : entry)))
                    }
                  />
                  <Button size="iconSm" variant="ghost" className="col-span-1" onClick={() => setReplacements((current) => current.filter((entry) => entry.variantId !== line.variantId))}>
                    ×
                  </Button>
                </div>
              ))}
            </div>
            <Field label="Notes">
              <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button loading={createMutation.isPending} disabled={!returnId || replacements.length === 0} onClick={() => createMutation.mutate()}>
                Create exchange
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ProductPicker
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        onAdd={(variant: PickerVariant, quantity: number) => {
          setReplacements((current) => [...current, { variantId: variant.variantId, sku: variant.sku, name: variant.productName, quantity, unitPrice: variant.price }]);
          setPickOpen(false);
        }}
      />
    </div>
  );
}
