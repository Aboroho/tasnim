'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, MessageSquarePlus, Truck, Undo2, XCircle } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogTrigger,
  Field,
  Input,
  InlineError,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
} from '@/components/ui';
import { formatDate, formatMoney, titleCase } from '@/lib/utils';

interface Item {
  id: string;
  productName: string;
  variantSku: string;
  quantity: number;
  unitPrice: string;
  unitCostSnapshot: string | null;
  lineDiscount: string;
  lineTotal: string;
  deliveredQty: number;
  returnedQty: number;
  refusedQty: number;
  damagedQty: number;
  lostQty: number;
  deliveryOutcome: string;
  variantId: string;
  outcomes: Array<{ id: string; outcome: string; deliveredQty: number; returnedQty: number; recordedAt: string }>;
  returnItems: Array<{ id: string; expectedQty: number; receivedQty: number; return: { reference: string; status: string } }>;
}

interface Order {
  id: string;
  orderNumber: string;
  orderDate: string;
  status: string;
  paymentMethod: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  channel: { name: string } | null;
  store: { name: string; code: string };
  subtotal: string;
  discountTotal: string;
  orderDiscount: string | null;
  shippingCharge: string;
  packagingCharge: string;
  totalAmount: string;
  paidAmount: string;
  codAmount: string;
  notes: string | null;
  items: Item[];
  bookings: Array<{
    id: string;
    status: string;
    consignmentId: string | null;
    trackingCode: string | null;
    courierStatus: string | null;
    bookedAt: string | null;
    lastSyncedAt: string | null;
    provider: { name: string };
    trackingEvents: Array<{ id: string; status: string; message: string | null; occurredAt: string }>;
  }>;
  returns: Array<{ id: string; reference: string; status: string; reason: string; createdAt: string }>;
  statusHistory: Array<{ id: string; toStatus: string; note: string | null; createdAt: string }>;
  notesList: Array<{ id: string; body: string; createdAt: string; isInternal: boolean }>;
  deliveryEvents: Array<{ id: string; outcome: string; deliveredQty: number; returnedQty: number; occurredAt: string; note: string | null }>;
  settlementAllocations: Array<{ id: string; paymentId: string; collectedAmount: string; netPayable: string; settlementDate: string | null; isActive: boolean }>;
  courierPaymentId: string | null;
  courierCollectedAmount: string | null;
  courierTotalCharge: string | null;
  courierReturnCharge: string | null;
  courierOtherDeductions: string | null;
  courierNetPayable: string | null;
  courierSettlementDate: string | null;
  courierSettlementStatus: string;
}

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const { push } = useToast();
  const [error, setError] = React.useState<string | null>(null);
  const [deliveryOpen, setDeliveryOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [cancelReason, setCancelReason] = React.useState('');
  const [noteOpen, setNoteOpen] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [dispatchOpen, setDispatchOpen] = React.useState(false);
  const [outcomes, setOutcomes] = React.useState<Record<string, { deliveredQty: number; returnedQty: number; refusedQty: number; damagedQty: number; lostQty: number }>>({});

  const query = useQuery({
    queryKey: ['order', params.id],
    queryFn: () => api.get<Order>(`/orders/${params.id}`),
    enabled: Boolean(params.id),
  });

  const refresh = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['order', params.id] }),
      queryClient.invalidateQueries({ queryKey: ['orders'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
    ]);
  }, [params.id, queryClient]);

  const statusMutation = useMutation({
    mutationFn: (status: string) => api.post(`/orders/${params.id}/status`, { status }),
    onSuccess: async () => {
      push('Order status updated', 'success');
      await refresh();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const dispatchMutation = useMutation({
    mutationFn: () => api.post(`/orders/${params.id}/dispatch`, {}),
    onSuccess: async () => {
      push('Order dispatched; stock reduced', 'success');
      setDispatchOpen(false);
      await refresh();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const cancelMutation = useMutation({
    mutationFn: () => api.post(`/orders/${params.id}/cancel`, { reason: cancelReason }),
    onSuccess: async () => {
      push('Order cancelled and reservation released', 'success');
      setCancelOpen(false);
      await refresh();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const noteMutation = useMutation({
    mutationFn: () => api.post(`/orders/${params.id}/notes`, { body: note, isInternal: true }),
    onSuccess: async () => {
      setNote('');
      setNoteOpen(false);
      await refresh();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const courierMutation = useMutation({
    mutationFn: () => api.post(`/couriers/orders/${params.id}/book`, {}),
    onSuccess: async () => {
      push('Courier booking created', 'success');
      await refresh();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const syncMutation = useMutation({
    mutationFn: () => api.post(`/couriers/orders/${params.id}/sync`, {}),
    onSuccess: async () => {
      push('Tracking refreshed', 'success');
      await refresh();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const deliveryMutation = useMutation({
    mutationFn: () =>
      api.post(`/orders/${params.id}/delivery-outcomes`, {
        items: Object.entries(outcomes)
          .filter(([, value]) => Object.values(value).some((quantity) => quantity > 0))
          .map(([orderItemId, value]) => ({ orderItemId, ...value })),
      }),
    onSuccess: async () => {
      push('Delivery outcomes recorded', 'success');
      setDeliveryOpen(false);
      await refresh();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  if (query.isLoading) {
    return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
  }
  if (query.isError || !query.data) {
    return (
      <Card className="p-6">
        <InlineError message={query.error ? errorMessage(query.error) : 'Order not found'} />
        <Link href="/orders" className="mt-3 inline-block">
          <Button variant="outline">Back to orders</Button>
        </Link>
      </Card>
    );
  }

  const order = query.data;
  const latestBooking = order.bookings[0];
  const canEdit = ['PENDING', 'CONFIRMED', 'ON_HOLD'].includes(order.status);
  const canDispatch = order.status === 'CONFIRMED';
  const canDeliver = ['DISPATCHED', 'PARTIALLY_DELIVERED'].includes(order.status);
  const canBook = ['PENDING', 'CONFIRMED'].includes(order.status);

  function openDelivery() {
    const initial: typeof outcomes = {};
    for (const item of order.items) {
      initial[item.id] = {
        deliveredQty: Math.max(0, item.quantity - item.deliveredQty - item.returnedQty - item.refusedQty - item.damagedQty - item.lostQty),
        returnedQty: 0,
        refusedQty: 0,
        damagedQty: 0,
        lostQty: 0,
      };
    }
    setOutcomes(initial);
    setDeliveryOpen(true);
  }

  return (
    <div>
      <PageHeader
        title={order.orderNumber}
        subtitle={`${formatDate(order.orderDate, true)} · ${order.channel?.name ?? 'No channel'} · ${order.store.name}`}
        actions={
          <>
            <Link href="/orders">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-4 w-4" /> Orders
              </Button>
            </Link>
            {can('order.edit') && canEdit ? (
              <Link href={`/orders/${order.id}/edit`}>
                <Button variant="outline" size="sm">
                  Edit
                </Button>
              </Link>
            ) : null}
            {can('order.status') && ['PENDING', 'ON_HOLD'].includes(order.status) ? (
              <Button size="sm" loading={statusMutation.isPending} onClick={() => statusMutation.mutate('CONFIRMED')}>
                <CheckCircle2 className="h-4 w-4" /> Confirm
              </Button>
            ) : null}
            {can('order.status') && order.status === 'PENDING' ? (
              <Button size="sm" variant="outline" onClick={() => statusMutation.mutate('ON_HOLD')}>
                Hold
              </Button>
            ) : null}
          </>
        }
      />

      {error ? (
        <div className="mb-4">
          <InlineError message={error} />
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Items</CardTitle>
              <StatusBadge status={order.status} />
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Price</th>
                    <th className="text-right">Line total</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <p className="font-medium">{item.productName}</p>
                        <p className="font-mono text-xs text-muted-foreground">{item.variantSku}</p>
                        {item.returnItems.length ? (
                          <p className="mt-1 text-[11px] text-amber-700">
                            Return {item.returnItems[0].return.reference} · {item.returnItems[0].return.status}
                          </p>
                        ) : null}
                      </td>
                      <td className="num text-right">{item.quantity}</td>
                      <td className="num text-right">{formatMoney(item.unitPrice)}</td>
                      <td className="num text-right">{formatMoney(item.lineTotal)}</td>
                      <td>
                        <p className="text-xs">{titleCase(item.deliveryOutcome)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {item.deliveredQty} delivered · {item.returnedQty} returned
                          {item.damagedQty ? ` · ${item.damagedQty} damaged` : ''}
                          {item.lostQty ? ` · ${item.lostQty} lost` : ''}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <CardContent className="grid gap-2 border-t text-sm sm:grid-cols-2">
              <MoneyRow label="Subtotal" value={order.subtotal} />
              <MoneyRow label="Discounts total" value={`-${order.discountTotal}`} />
              {order.orderDiscount === null ? (
                <p className="text-xs text-amber-800">Legacy discount breakdown is unknown; see source records before repricing.</p>
              ) : <MoneyRow label="Order-level discount" value={`-${order.orderDiscount}`} />}
              <MoneyRow label="Shipping" value={order.shippingCharge} />
              <MoneyRow label="Packaging" value={order.packagingCharge} />
              <MoneyRow label="Total" value={order.totalAmount} strong />
              <MoneyRow label="Paid" value={order.paidAmount} />
              <MoneyRow label="COD" value={order.codAmount} strong />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Fulfilment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {canDispatch && can('order.dispatch') ? (
                  <Button size="sm" onClick={() => setDispatchOpen(true)}>
                    <Truck className="h-4 w-4" /> Dispatch all items
                  </Button>
                ) : null}
                {canDeliver && can('order.delivery') ? (
                  <Button size="sm" variant="secondary" onClick={openDelivery}>
                    <CheckCircle2 className="h-4 w-4" /> Record delivery
                  </Button>
                ) : null}
                {canBook && can('courier.book') ? (
                  <Button size="sm" variant="outline" loading={courierMutation.isPending} onClick={() => courierMutation.mutate()}>
                    <Truck className="h-4 w-4" /> {latestBooking ? 'Re-book courier' : 'Book Steadfast'}
                  </Button>
                ) : null}
                {latestBooking && can('courier.track') ? (
                  <Button size="sm" variant="ghost" loading={syncMutation.isPending} onClick={() => syncMutation.mutate()}>
                    Sync tracking
                  </Button>
                ) : null}
                {canEdit && can('order.cancel') ? (
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setCancelOpen(true)}>
                    <XCircle className="h-4 w-4" /> Cancel order
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => setNoteOpen(true)}>
                  <MessageSquarePlus className="h-4 w-4" /> Add note
                </Button>
              </div>

              {latestBooking ? (
                <div className="rounded-xl border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">{latestBooking.provider.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {latestBooking.consignmentId ?? 'No consignment'} · {latestBooking.trackingCode ?? 'No tracking'}
                      </p>
                    </div>
                    <StatusBadge status={latestBooking.status} />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Courier status: {latestBooking.courierStatus ?? '—'} · synced {formatDate(latestBooking.lastSyncedAt, true)}
                  </p>
                  {latestBooking.trackingEvents.length ? (
                    <ul className="mt-2 space-y-1 border-t pt-2 text-xs text-muted-foreground">
                      {latestBooking.trackingEvents.slice(0, 3).map((event) => (
                        <li key={event.id}>
                          {formatDate(event.occurredAt, true)} · {event.status} {event.message ? `— ${event.message}` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No courier booking yet. Booking is separate from dispatch; stock leaves when you dispatch.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {[...order.statusHistory].reverse().map((entry) => (
                <div key={entry.id} className="flex gap-3">
                  <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  <div>
                    <p className="font-medium">{titleCase(entry.toStatus)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(entry.createdAt, true)}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </p>
                  </div>
                </div>
              ))}
              {order.deliveryEvents.map((event) => (
                <div key={event.id} className="flex gap-3">
                  <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                  <div>
                    <p className="font-medium">Delivery: {titleCase(event.outcome)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(event.occurredAt, true)} · {event.deliveredQty} delivered, {event.returnedQty} returned
                      {event.note ? ` · ${event.note}` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Customer</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p className="font-medium">{order.customerName}</p>
              <p className="num text-muted-foreground">{order.customerPhone}</p>
              <p className="text-muted-foreground">{order.customerAddress}</p>
              <p className="pt-2 text-xs text-muted-foreground">Payment: {order.paymentMethod}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Settlement</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Status</span>
                <StatusBadge status={order.courierSettlementStatus} />
              </div>
              <MoneyRow label="Payment ID" value={order.courierPaymentId ?? '—'} />
              <MoneyRow label="Collected" value={order.courierCollectedAmount ? formatMoney(order.courierCollectedAmount) : '—'} />
              <MoneyRow label="Charges" value={order.courierTotalCharge ? formatMoney(order.courierTotalCharge) : '—'} />
              <MoneyRow label="Net payable" value={order.courierNetPayable ? formatMoney(order.courierNetPayable) : '—'} />
              <MoneyRow label="Settlement date" value={order.courierSettlementDate ? formatDate(order.courierSettlementDate) : '—'} />
              {order.settlementAllocations.some((allocation) => allocation.isActive) ? (
                <p className="rounded-lg bg-secondary px-3 py-2 text-[11px] text-muted-foreground">
                  Allocated from payment{' '}
                  {order.settlementAllocations.find((allocation) => allocation.isActive)?.paymentId}
                </p>
              ) : null}
              <Link href="/settlements" className="block text-xs font-semibold text-primary">
                Open settlements
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Returns</CardTitle>
              <Link href={`/returns?orderId=${order.id}`} className="text-xs font-semibold text-primary">
                Manage
              </Link>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {order.returns.length === 0 ? (
                <p className="text-xs text-muted-foreground">No returns recorded.</p>
              ) : (
                order.returns.map((entry) => (
                  <Link key={entry.id} href={`/returns/${entry.id}`} className="flex items-center justify-between rounded-lg border px-3 py-2">
                    <div>
                      <p className="text-xs font-medium">{entry.reference}</p>
                      <p className="text-[11px] text-muted-foreground">{titleCase(entry.reason)}</p>
                    </div>
                    <StatusBadge status={entry.status} />
                  </Link>
                ))
              )}
              {can('return.manage') ? (
                <Link href={`/returns?orderId=${order.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                  <Undo2 className="h-3.5 w-3.5" /> Request a return
                </Link>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Internal notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {order.notesList.length === 0 ? (
                <p className="text-xs text-muted-foreground">No notes yet.</p>
              ) : (
                order.notesList.map((entry) => (
                  <div key={entry.id} className="rounded-lg bg-secondary/60 px-3 py-2">
                    <p className="text-xs">{entry.body}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">{formatDate(entry.createdAt, true)}</p>
                  </div>
                ))
              )}
              {order.notes ? <p className="text-xs italic text-muted-foreground">Order note: {order.notes}</p> : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={dispatchOpen} onOpenChange={setDispatchOpen}>
        <DialogContent title="Dispatch every item?" description="Stock leaves this store and moves to 'with courier'. Partial dispatch is not allowed.">
          <InlineError message={error} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDispatchOpen(false)}>
              Cancel
            </Button>
            <Button loading={dispatchMutation.isPending} onClick={() => dispatchMutation.mutate()}>
              Dispatch order
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={deliveryOpen} onOpenChange={setDeliveryOpen}>
        <DialogContent title="Record delivery outcomes" description="Enter quantities per item. Blank or zero lines are ignored." className="max-w-2xl">
          <div className="space-y-3">
            {order.items.map((item) => {
              const value = outcomes[item.id] ?? { deliveredQty: 0, returnedQty: 0, refusedQty: 0, damagedQty: 0, lostQty: 0 };
              return (
                <div key={item.id} className="rounded-xl border p-3">
                  <p className="text-sm font-medium">{item.productName}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{item.variantSku} · ordered {item.quantity}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {(
                      [
                        ['deliveredQty', 'Delivered'],
                        ['returnedQty', 'Returned'],
                        ['refusedQty', 'Refused'],
                        ['damagedQty', 'Damaged'],
                        ['lostQty', 'Lost'],
                      ] as const
                    ).map(([key, label]) => (
                      <Field key={key} label={label}>
                        <Input
                          type="number"
                          min={0}
                          className="h-9"
                          value={value[key]}
                          onChange={(event) =>
                            setOutcomes((current) => ({
                              ...current,
                              [item.id]: { ...value, [key]: Math.max(0, Number(event.target.value) || 0) },
                            }))
                          }
                        />
                      </Field>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <InlineError message={error} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeliveryOpen(false)}>
              Cancel
            </Button>
            <Button loading={deliveryMutation.isPending} onClick={() => deliveryMutation.mutate()}>
              Save outcomes
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent title="Cancel order" description="Reserved stock is released. This cannot be undone.">
          <Field label="Reason" htmlFor="cancel-reason">
            <Textarea id="cancel-reason" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} />
          </Field>
          <InlineError message={error} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Keep order
            </Button>
            <Button
              variant="destructive"
              loading={cancelMutation.isPending}
              disabled={cancelReason.trim().length < 3}
              onClick={() => cancelMutation.mutate()}
            >
              Cancel order
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={noteOpen} onOpenChange={setNoteOpen}>
        <DialogContent title="Add internal note" description="Visible to staff only.">
          <Field label="Note" htmlFor="note-body">
            <Textarea id="note-body" value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <InlineError message={error} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setNoteOpen(false)}>
              Close
            </Button>
            <Button loading={noteMutation.isPending} disabled={!note.trim()} onClick={() => noteMutation.mutate()}>
              Save note
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MoneyRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={strong ? 'font-semibold' : 'text-muted-foreground'}>{label}</span>
      <span className={`num ${strong ? 'font-semibold' : ''}`}>{formatMoney(value)}</span>
    </div>
  );
}
