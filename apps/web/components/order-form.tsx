'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useToast } from '@/app/providers';
import { Button, Card, CardContent, CardHeader, CardTitle, Field, Input, InlineError, Select, Textarea } from '@/components/ui';
import { ProductPicker, type PickerVariant } from '@/components/product-picker';
import { formatMoney } from '@/lib/utils';

interface OrderMeta {
  channels: Array<{ id: string; code: string; name: string }>;
  paymentMethods: string[];
  defaults: { shippingCharge: string; packagingCharge: string; codEnabled: boolean; currency: string; lowStockThreshold: number };
}

interface Line {
  variantId: string;
  sku: string;
  name: string;
  attributes: string;
  unitPrice: string;
  quantity: number;
  lineDiscount: string;
  available: number;
}

export function OrderForm() {
  const router = useRouter();
  const { push } = useToast();
  const idempotencyKey = React.useRef<string>(crypto.randomUUID());
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [lines, setLines] = React.useState<Line[]>([]);
  const [form, setForm] = React.useState({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    channelId: '',
    orderDiscount: '0',
    shippingCharge: '0',
    packagingCharge: '0',
    paidAmount: '0',
    paymentMethod: 'COD',
    notes: '',
  });
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const metaQuery = useQuery({
    queryKey: ['order-meta'],
    queryFn: () => api.get<OrderMeta>('/orders/meta'),
    staleTime: 5 * 60_000,
  });

  React.useEffect(() => {
    if (!metaQuery.data) return;
    setForm((current) => ({
      ...current,
      channelId: current.channelId || metaQuery.data!.channels[0]?.id || '',
      shippingCharge: current.shippingCharge === '0' ? metaQuery.data!.defaults.shippingCharge : current.shippingCharge,
      packagingCharge:
        current.packagingCharge === '0' ? metaQuery.data!.defaults.packagingCharge : current.packagingCharge,
    }));
  }, [metaQuery.data]);

  const subtotal = lines.reduce((sum, line) => {
    const gross = Number(line.unitPrice || 0) * line.quantity;
    return sum + Math.max(0, gross - Number(line.lineDiscount || 0));
  }, 0);
  const orderDiscount = Math.min(Number(form.orderDiscount || 0), subtotal);
  const total = Math.max(0, subtotal - orderDiscount + Number(form.shippingCharge || 0) + Number(form.packagingCharge || 0));
  const paid = Math.min(Number(form.paidAmount || 0), total);
  const cod = Math.max(0, total - paid);

  const mutation = useMutation({
    mutationFn: () =>
      api.post<{ id: string; orderNumber: string }>('/orders', {
        customerName: form.customerName.trim(),
        customerPhone: form.customerPhone.trim(),
        customerAddress: form.customerAddress.trim(),
        channelId: form.channelId,
        items: lines.map((line) => ({
          variantId: line.variantId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineDiscount: line.lineDiscount === '' ? '0' : line.lineDiscount,
        })),
        orderDiscount: form.orderDiscount || '0',
        shippingCharge: form.shippingCharge || '0',
        packagingCharge: form.packagingCharge || '0',
        paidAmount: form.paidAmount || '0',
        paymentMethod: form.paymentMethod,
        notes: form.notes.trim() || undefined,
        idempotencyKey: idempotencyKey.current,
      }),
    onSuccess: (order) => {
      push(`Order ${order.orderNumber} created`, 'success');
      router.push(`/orders/${order.id}`);
    },
    onError: (caught) => {
      if (caught instanceof ApiError) {
        const map: Record<string, string> = {};
        if (Array.isArray(caught.details)) {
          for (const entry of caught.details as Array<{ field?: string; messages?: string[] }>) {
            if (entry.field && entry.messages?.[0]) map[entry.field] = entry.messages[0];
          }
        }
        setFieldErrors(map);
        setError(caught.message);
      } else {
        setError(errorMessage(caught));
      }
    },
  });

  function addLine(variant: PickerVariant, quantity: number) {
    setLines((current) => {
      const existing = current.find((line) => line.variantId === variant.variantId);
      if (existing) {
        return current.map((line) =>
          line.variantId === variant.variantId
            ? { ...line, quantity: Math.min(variant.available, line.quantity + quantity) }
            : line,
        );
      }
      return [
        ...current,
        {
          variantId: variant.variantId,
          sku: variant.sku,
          name: variant.productName,
          attributes: variant.attributes.map((attribute) => attribute.value).join(' / '),
          unitPrice: variant.price,
          quantity,
          lineDiscount: '0',
          available: variant.available,
        },
      ];
    });
    setPickerOpen(false);
  }

  function updateLine(variantId: string, patch: Partial<Line>) {
    setLines((current) => current.map((line) => (line.variantId === variantId ? { ...line, ...patch } : line)));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    if (lines.length === 0) {
      setError('Add at least one product to the order');
      return;
    }
    mutation.mutate();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Customer</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" htmlFor="customerName" error={fieldErrors.customerName}>
                <Input
                  id="customerName"
                  required
                  value={form.customerName}
                  onChange={(event) => setForm({ ...form, customerName: event.target.value })}
                  placeholder="Ayesha Rahman"
                />
              </Field>
              <Field label="Phone" htmlFor="customerPhone" hint="01XXXXXXXXX" error={fieldErrors.customerPhone}>
                <Input
                  id="customerPhone"
                  required
                  inputMode="tel"
                  value={form.customerPhone}
                  onChange={(event) => setForm({ ...form, customerPhone: event.target.value })}
                  placeholder="01712345678"
                />
              </Field>
              <Field
                label="Delivery address"
                htmlFor="customerAddress"
                className="sm:col-span-2"
                error={fieldErrors.customerAddress}
              >
                <Textarea
                  id="customerAddress"
                  required
                  minLength={5}
                  value={form.customerAddress}
                  onChange={(event) => setForm({ ...form, customerAddress: event.target.value })}
                  placeholder="House, road, area, city"
                />
              </Field>
              <Field label="Channel" htmlFor="channelId" error={fieldErrors.channelId}>
                <Select
                  id="channelId"
                  required
                  value={form.channelId}
                  onChange={(event) => setForm({ ...form, channelId: event.target.value })}
                >
                  <option value="">Select channel…</option>
                  {metaQuery.data?.channels.map((channel) => (
                    <option key={channel.id} value={channel.id}>
                      {channel.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Payment method" htmlFor="paymentMethod">
                <Select
                  id="paymentMethod"
                  value={form.paymentMethod}
                  onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}
                >
                  {metaQuery.data?.paymentMethods.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </Select>
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>Items</CardTitle>
                <p className="text-xs text-muted-foreground">Prices are snapshotted at creation</p>
              </div>
              <Button type="button" size="sm" onClick={() => setPickerOpen(true)}>
                <Search className="h-4 w-4" /> Add products
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {lines.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-sm text-muted-foreground hover:bg-accent/40"
                >
                  <Search className="h-5 w-5" />
                  Search the catalogue to add the first item
                </button>
              ) : (
                lines.map((line) => (
                  <div key={line.variantId} className="rounded-xl border p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{line.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {line.attributes} · <span className="font-mono">{line.sku}</span>
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">{line.available} available</p>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove line"
                        onClick={() => setLines((current) => current.filter((entry) => entry.variantId !== line.variantId))}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <Field label="Unit price">
                        <Input
                          className="h-9"
                          inputMode="decimal"
                          value={line.unitPrice}
                          onChange={(event) => updateLine(line.variantId, { unitPrice: event.target.value })}
                        />
                      </Field>
                      <Field label="Qty">
                        <div className="flex h-9 items-center rounded-xl border">
                          <button
                            type="button"
                            className="px-2 text-muted-foreground disabled:opacity-40"
                            disabled={line.quantity <= 1}
                            onClick={() => updateLine(line.variantId, { quantity: line.quantity - 1 })}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="num flex-1 text-center text-sm">{line.quantity}</span>
                          <button
                            type="button"
                            className="px-2 text-muted-foreground disabled:opacity-40"
                            disabled={line.quantity >= line.available}
                            onClick={() => updateLine(line.variantId, { quantity: line.quantity + 1 })}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </Field>
                      <Field label="Line discount">
                        <Input
                          className="h-9"
                          inputMode="decimal"
                          value={line.lineDiscount}
                          onChange={(event) => updateLine(line.variantId, { lineDiscount: event.target.value })}
                        />
                      </Field>
                      <div>
                        <p className="field-label">Line total</p>
                        <p className="num flex h-9 items-center text-sm font-semibold">
                          {formatMoney(
                            Math.max(
                              0,
                              Number(line.unitPrice || 0) * line.quantity - Number(line.lineDiscount || 0),
                            ).toFixed(2),
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                placeholder="Gift wrap, delivery instructions, conversation reference…"
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="lg:sticky lg:top-20">
            <CardHeader>
              <CardTitle>Order summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <SummaryRow label="Subtotal" value={subtotal} />
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Order discount</span>
                <Input
                  className="h-8 w-24 text-right"
                  inputMode="decimal"
                  value={form.orderDiscount}
                  onChange={(event) => setForm({ ...form, orderDiscount: event.target.value })}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Shipping</span>
                <Input
                  className="h-8 w-24 text-right"
                  inputMode="decimal"
                  value={form.shippingCharge}
                  onChange={(event) => setForm({ ...form, shippingCharge: event.target.value })}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Packaging</span>
                <Input
                  className="h-8 w-24 text-right"
                  inputMode="decimal"
                  value={form.packagingCharge}
                  onChange={(event) => setForm({ ...form, packagingCharge: event.target.value })}
                />
              </div>
              <div className="my-2 border-t" />
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Total</span>
                <span className="num text-lg font-semibold text-primary">{formatMoney(total.toFixed(2))}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Paid now</span>
                <Input
                  className="h-8 w-24 text-right"
                  inputMode="decimal"
                  value={form.paidAmount}
                  onChange={(event) => setForm({ ...form, paidAmount: event.target.value })}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">COD</span>
                <span className="num text-sm font-medium">{formatMoney(cod.toFixed(2))}</span>
              </div>

              <InlineError message={error} />
              <Button type="submit" className="w-full" size="lg" loading={mutation.isPending}>
                Create order
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                Stock is reserved immediately. Dispatch must include every item.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <ProductPicker open={pickerOpen} onClose={() => setPickerOpen(false)} onAdd={addLine} />
    </form>
  );
}

function SummaryRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="num">{formatMoney(value.toFixed(2))}</span>
    </div>
  );
}
