'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Search, Truck, Wifi } from 'lucide-react';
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
  InlineError,
  Input,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui';
import { formatDate, formatMoney, titleCase } from '@/lib/utils';

interface BookingRow {
  id: string;
  status: string;
  invoiceRef: string;
  consignmentId: string | null;
  trackingCode: string | null;
  courierStatus: string | null;
  recipientName: string;
  recipientPhone: string;
  codAmount: string;
  deliveryCharge: string | null;
  bookedAt: string | null;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  order: { id: string; orderNumber: string; status: string; customerName: string };
  provider: { code: string; name: string };
  trackingEvents?: Array<{ id: string; status: string; message: string | null; occurredAt: string }>;
}

interface ProviderInfo {
  code: string;
  name: string;
  configured: boolean;
  isActive?: boolean;
}

export default function CouriersPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [detailId, setDetailId] = React.useState<string | null>(null);

  const bookingsQuery = useQuery({
    queryKey: ['courier-bookings', page, search, status],
    queryFn: () => api.page<BookingRow>('/couriers/bookings', { page, pageSize: 20, search: search || undefined, status: status || undefined }),
  });
  const providersQuery = useQuery({
    queryKey: ['courier-providers'],
    queryFn: () => api.get<ProviderInfo[]>('/couriers/providers'),
    staleTime: 300_000,
  });
  const detailQuery = useQuery({
    queryKey: ['courier-booking', detailId],
    queryFn: () => api.get<BookingRow>(`/couriers/bookings/${detailId}`),
    enabled: Boolean(detailId),
  });

  const ping = useMutation({
    mutationFn: () => api.get<{ reachable: boolean; status: number }>('/couriers/ping'),
    onSuccess: (result) => push(result.reachable ? 'Steadfast reachable' : `Steadfast returned HTTP ${result.status}`, result.reachable ? 'success' : 'error'),
    onError: (caught) => setError(errorMessage(caught)),
  });

  const sync = useMutation({
    mutationFn: (id: string) => api.post(`/couriers/bookings/${id}/sync`),
    onSuccess: async () => {
      push('Tracking synced', 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['courier-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['courier-booking'] }),
        queryClient.invalidateQueries({ queryKey: ['order'] }),
        queryClient.invalidateQueries({ queryKey: ['orders'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const bookings = bookingsQuery.data?.items ?? [];
  const providers = Array.isArray(providersQuery.data) ? providersQuery.data : [];
  const detail = detailQuery.data;

  return (
    <div>
      <PageHeader
        title="Couriers"
        subtitle="Steadfast consignments, tracking and COD"
        actions={
          <Button size="sm" variant="outline" loading={ping.isPending} onClick={() => ping.mutate()}>
            <Wifi className="h-4 w-4" /> Ping provider
          </Button>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {providers.map((provider) => (
          <Badge key={provider.code} variant={provider.configured ? 'success' : 'muted'}>
            {provider.name}: {provider.configured ? 'configured' : 'credentials missing'}
          </Badge>
        ))}
      </div>

      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            placeholder="Invoice, consignment, tracking, phone…"
            className="pl-9"
          />
        </div>
        <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="sm:w-44">
          <option value="">All statuses</option>
          {['PENDING', 'BOOKED', 'FAILED', 'IN_TRANSIT', 'DELIVERED', 'RETURNED', 'CANCELLED'].map((option) => (
            <option key={option} value={option}>{titleCase(option)}</option>
          ))}
        </Select>
      </div>

      <InlineError message={error} />

      <Card>
        {bookingsQuery.isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : bookings.length === 0 ? (
          <EmptyState
            title="No courier bookings"
            description="Book a consignment from an order's detail page, or configure Steadfast credentials first."
            icon={<Truck className="h-5 w-5" />}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Order</th>
                  <th>Recipient</th>
                  <th>Tracking</th>
                  <th className="text-right">COD</th>
                  <th>Status</th>
                  <th className="text-right">Synced</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {bookings.map((booking) => (
                  <tr key={booking.id} className="cursor-pointer" onClick={() => setDetailId(booking.id)}>
                    <td className="font-mono text-xs">{booking.invoiceRef}</td>
                    <td className="font-mono text-xs">{booking.order.orderNumber}</td>
                    <td>
                      <p>{booking.recipientName}</p>
                      <p className="text-[11px] text-muted-foreground">{booking.recipientPhone}</p>
                    </td>
                    <td className="font-mono text-[11px]">{booking.trackingCode ?? booking.consignmentId ?? '—'}</td>
                    <td className="num text-right">{formatMoney(booking.codAmount)}</td>
                    <td>
                      <StatusBadge status={booking.courierStatus ?? booking.status} />
                      {booking.errorMessage ? <p className="mt-1 text-[10px] text-destructive">{booking.errorMessage}</p> : null}
                    </td>
                    <td className="text-right text-[11px] text-muted-foreground">
                      {booking.lastSyncedAt ? formatDate(booking.lastSyncedAt, true) : 'Never'}
                    </td>
                    <td className="text-right">
                      {can('courier.track') ? (
                        <Button
                          size="sm"
                          variant="outline"
                          loading={sync.isPending}
                          onClick={(event) => {
                            event.stopPropagation();
                            sync.mutate(booking.id);
                          }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {bookingsQuery.data ? (
          <Pagination page={bookingsQuery.data.meta.page} totalPages={bookingsQuery.data.meta.totalPages} total={bookingsQuery.data.meta.total} onChange={setPage} />
        ) : null}
      </Card>

      <Dialog open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent title={detail ? `Booking ${detail.invoiceRef}` : 'Booking'} description={detail ? `${detail.provider.name} · ${detail.order.orderNumber}` : undefined}>
          {!detail ? (
            <TableSkeleton rows={4} cols={2} />
          ) : (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Info label="Consignment" value={detail.consignmentId ?? '—'} />
                <Info label="Tracking" value={detail.trackingCode ?? '—'} />
                <Info label="Courier status" value={detail.courierStatus ?? '—'} />
                <Info label="COD" value={formatMoney(detail.codAmount)} />
                <Info label="Delivery charge" value={detail.deliveryCharge ? formatMoney(detail.deliveryCharge) : '—'} />
                <Info label="Booked" value={detail.bookedAt ? formatDate(detail.bookedAt, true) : '—'} />
              </div>
              {detail.errorMessage ? <InlineError message={detail.errorMessage} /> : null}
              <div>
                <p className="mb-1 text-xs font-semibold">Tracking history</p>
                {detail.trackingEvents?.length ? (
                  detail.trackingEvents.map((event) => (
                    <div key={event.id} className="border-t py-1 text-[11px]">
                      <span className="font-medium">{titleCase(event.status)}</span>
                      <span className="text-muted-foreground"> · {formatDate(event.occurredAt, true)}</span>
                      {event.message ? <p className="text-muted-foreground">{event.message}</p> : null}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-muted-foreground">No tracking events yet.</p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline" loading={sync.isPending} onClick={() => sync.mutate(detail.id)}>
                  <RefreshCw className="h-4 w-4" /> Sync now
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className="font-mono text-xs">{value}</p>
    </div>
  );
}
