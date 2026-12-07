'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Lock, Plus } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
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
import { ProductPicker, type PickerVariant } from '@/components/product-picker';
import type { JSX } from 'react';

interface OrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  notes: string | null;
  channelId: string;
  discountTotal: string;
  orderDiscount: string | null;
  shippingCharge: string;
  packagingCharge: string;
  subtotal: string;
  totalAmount: string;
  items: Array<{ id: string; variantId: string; variantSku: string; productName: string; quantity: number; unitPrice: string; lineDiscount: string }>;
}

interface Channel { id: string; code: string; name: string }

interface EditLine {
  variantId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: string;
  lineDiscount: string;
}

const LOCKED = ['DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'RETURNED', 'CANCELLED'];

export default function EditOrderPage(): JSX.Element {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const { push } = useToast();
  const [error, setError] = React.useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [form, setForm] = React.useState({ customerName: '', customerPhone: '', customerAddress: '', channelId: '', orderDiscount: '0', shippingCharge: '0', packagingCharge: '0', notes: '' });
  const [lines, setLines] = React.useState<EditLine[]>([]);
  const [initialised, setInitialised] = React.useState(false);

  const orderQuery = useQuery({
    queryKey: ['order', params.id],
    queryFn: () => api.get<OrderDetail>(`/orders/${params.id}`),
    enabled: Boolean(params.id),
  });
  const metaQuery = useQuery({
    queryKey: ['orders-meta'],
    queryFn: () => api.get<{ channels: Channel[] }>('/orders/meta'),
    staleTime: 300_000,
  });

  React.useEffect(() => {
    const order = orderQuery.data;
    if (!order || initialised) return;
    setForm({
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      customerAddress: order.customerAddress,
      channelId: order.channelId,
      orderDiscount: order.orderDiscount ?? '',
      shippingCharge: order.shippingCharge,
      packagingCharge: order.packagingCharge,
      notes: order.notes ?? '',
    });
    setLines(
      order.items.map((item) => ({
        variantId: item.variantId,
        sku: item.variantSku,
        name: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineDiscount: item.lineDiscount,
      })),
    );
    setInitialised(true);
  }, [orderQuery.data, initialised]);

  const mutation = useMutation({
    mutationFn: () =>
      api.patch(`/orders/${params.id}`, {
        customerName: form.customerName.trim(),
        customerPhone: form.customerPhone.trim(),
        customerAddress: form.customerAddress.trim(),
        channelId: form.channelId,
        orderDiscount: form.orderDiscount || undefined,
        shippingCharge: form.shippingCharge,
        packagingCharge: form.packagingCharge,
        notes: form.notes.trim() || undefined,
        items: lines.map((line) => ({
          variantId: line.variantId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineDiscount: line.lineDiscount,
        })),
      }),
    onSuccess: async () => {
      push('Order updated', 'success');
      await queryClient.invalidateQueries({ queryKey: ['order', params.id] });
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      router.push(`/orders/${params.id}`);
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  if (orderQuery.isLoading) return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
  if (orderQuery.isError || !orderQuery.data) {
    return <InlineError message={orderQuery.error ? errorMessage(orderQuery.error) : 'Order not found'} />;
  }

  const order = orderQuery.data;
  const locked = LOCKED.includes(order.status);
  const channels = metaQuery.data?.channels ?? [];

  if (!can('order.edit') || locked) {
    return (
      <div>
        <PageHeader title={`Edit ${order.orderNumber}`} actions={<Link href={`/orders/${order.id}`}><Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4" /> Order</Button></Link>} />
        <Card className="p-6">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Lock className="h-4 w-4" />
            {locked ? 'Dispatched or closed orders are locked. Use returns, exchanges or an authorized correction.' : 'You do not have permission to edit orders.'}
          </p>
        </Card>
      </div>
    );
  }

  const subtotal = lines.reduce((sum, line) => sum + line.quantity * Number(line.unitPrice), 0);
  const lineDiscounts = lines.reduce((sum, line) => sum + Number(line.lineDiscount || 0), 0);
  const total = subtotal - lineDiscounts - Number(form.orderDiscount || 0) + Number(form.shippingCharge || 0) + Number(form.packagingCharge || 0);

  return (
    <div>
      <PageHeader
        title={`Edit ${order.orderNumber}`}
        subtitle="Totals are recomputed server-side; stock reservations adjust to the new quantities"
        actions={<Link href={`/orders/${order.id}`}><Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4" /> Back</Button></Link>}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          mutation.mutate();
        }}
        className="grid gap-4 lg:grid-cols-3"
      >
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>Customer</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Field label="Name">
                <Input value={form.customerName} onChange={(event) => setForm({ ...form, customerName: event.target.value })} required />
              </Field>
              <Field label="Phone">
                <Input value={form.customerPhone} onChange={(event) => setForm({ ...form, customerPhone: event.target.value })} required />
              </Field>
              <Field label="Address" className="sm:col-span-2">
                <Textarea value={form.customerAddress} onChange={(event) => setForm({ ...form, customerAddress: event.target.value })} required />
              </Field>
              <Field label="Channel">
                <Select value={form.channelId} onChange={(event) => setForm({ ...form, channelId: event.target.value })}>
                  <option value="">Select channel…</option>
                  {channels.map((channel) => (
                    <option key={channel.id} value={channel.id}>{channel.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Notes">
                <Input value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Items</CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
                <Plus className="h-4 w-4" /> Add item
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {lines.map((line) => (
                <div key={line.variantId} className="grid grid-cols-12 items-center gap-2 rounded-lg border p-2">
                  <div className="col-span-5 min-w-0">
                    <p className="truncate text-xs font-medium">{line.name}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{line.sku}</p>
                  </div>
                  <Input
                    type="number"
                    min={1}
                    className="col-span-2 h-8"
                    value={line.quantity}
                    onChange={(event) =>
                      setLines((current) => current.map((entry) => (entry.variantId === line.variantId ? { ...entry, quantity: Math.max(1, Number(event.target.value) || 1) } : entry)))
                    }
                  />
                  <Input
                    inputMode="decimal"
                    className="col-span-2 h-8"
                    value={line.unitPrice}
                    onChange={(event) =>
                      setLines((current) => current.map((entry) => (entry.variantId === line.variantId ? { ...entry, unitPrice: event.target.value } : entry)))
                    }
                  />
                  <Input
                    inputMode="decimal"
                    className="col-span-2 h-8"
                    value={line.lineDiscount}
                    onChange={(event) =>
                      setLines((current) => current.map((entry) => (entry.variantId === line.variantId ? { ...entry, lineDiscount: event.target.value } : entry)))
                    }
                  />
                  <Button
                    type="button"
                    size="iconSm"
                    variant="ghost"
                    className="col-span-1"
                    disabled={lines.length === 1}
                    onClick={() => setLines((current) => current.filter((entry) => entry.variantId !== line.variantId))}
                  >
                    ×
                  </Button>
                </div>
              ))}
              <p className="text-[11px] text-muted-foreground">Columns: quantity · unit price · line discount</p>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Charges</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {order.orderDiscount === null ? (
                <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 sm:col-span-2">
                  This legacy order has an aggregate discount whose order-level split is unknown. Confirm the order discount from source records before repricing; the historical line discounts will not be changed automatically.
                </p>
              ) : null}
              <Field label={order.orderDiscount === null ? 'Reviewed order discount (required)' : 'Order discount'}>
                <Input inputMode="decimal" required={order.orderDiscount === null} value={form.orderDiscount} onChange={(event) => setForm({ ...form, orderDiscount: event.target.value })} />
              </Field>
              <Field label="Shipping charge">
                <Input inputMode="decimal" value={form.shippingCharge} onChange={(event) => setForm({ ...form, shippingCharge: event.target.value })} />
              </Field>
              <Field label="Packaging charge">
                <Input inputMode="decimal" value={form.packagingCharge} onChange={(event) => setForm({ ...form, packagingCharge: event.target.value })} />
              </Field>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Totals</CardTitle></CardHeader>
            <CardContent className="space-y-1 text-sm">
              <Row label="Subtotal" value={formatMoney(subtotal)} />
              <Row label="Line discounts" value={`-${formatMoney(lineDiscounts)}`} />
              <Row label="Order discount" value={`-${formatMoney(form.orderDiscount || '0')}`} />
              <Row label="Shipping" value={formatMoney(form.shippingCharge || '0')} />
              <Row label="Packaging" value={formatMoney(form.packagingCharge || '0')} />
              <div className="flex justify-between border-t pt-2 font-semibold">
                <span>Total</span>
                <span className="num">{formatMoney(Math.max(0, total))}</span>
              </div>
              <InlineError message={error} />
              <Button type="submit" className="mt-2 w-full" size="lg" loading={mutation.isPending} disabled={lines.length === 0}>
                Save changes
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>

      <ProductPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onAdd={(variant: PickerVariant, quantity: number) => {
          setLines((current) =>
            current.some((line) => line.variantId === variant.variantId)
              ? current
              : [...current, { variantId: variant.variantId, sku: variant.sku, name: variant.productName, quantity, unitPrice: variant.price, lineDiscount: '0' }],
          );
          setPickerOpen(false);
        }}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-xs text-muted-foreground">
      <span>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}
