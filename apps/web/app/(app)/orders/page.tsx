'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api';
import { Download, Plus, Search, ShoppingBag } from 'lucide-react';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import { InlineError } from '@/components/ui';
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui';
import { downloadCsv, formatDate, formatMoney } from '@/lib/utils';

interface OrderRow {
  id: string;
  orderNumber: string;
  orderDate: string;
  status: string;
  customerName: string;
  customerPhone: string;
  channel: { id: string; name: string } | null;
  itemCount: number;
  totalAmount: string;
  codAmount: string;
  courierStatus: string | null;
  latestBooking: { consignmentId: string | null; trackingCode: string | null; status: string } | null;
  courierPaymentId: string | null;
  courierNetPayable: string | null;
  courierSettlementStatus: string;
}

const STATUSES = [
  'PENDING',
  'CONFIRMED',
  'ON_HOLD',
  'DISPATCHED',
  'PARTIALLY_DELIVERED',
  'DELIVERED',
  'RETURNED',
  'CANCELLED',
];

export default function OrdersPage() {
  const { me, can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [page, setPage] = React.useState(1);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [bulkError, setBulkError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [status, setStatus] = React.useState('');

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useQuery({
    queryKey: ['orders', me?.activeStoreId, page, debounced, status],
    queryFn: () =>
      api.page<OrderRow>('/orders', {
        page,
        pageSize: 20,
        search: debounced || undefined,
        status: status || undefined,
        sortBy: 'orderDate',
        sortDir: 'desc',
      }),
    enabled: Boolean(me?.activeStoreId),
  });

  const bulkBook = useMutation({
    mutationFn: () => api.post<{ total: number; booked: number; failed: number; results: Array<{ orderId: string; status: string; error?: { message?: string } }> }>('/couriers/bookings/bulk', { orderIds: selected }),
    onSuccess: async (result) => {
      push(`${result.booked} booked, ${result.failed} failed`, result.failed ? 'error' : 'success');
      setSelected([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['orders'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['courier-bookings'] }),
      ]);
    },
    onError: (caught) => setBulkError(errorMessage(caught)),
  });

  const rows = query.data?.items ?? [];
  const bookable = rows.filter((row) => row.status === 'CONFIRMED');
  const allSelected = bookable.length > 0 && bookable.every((row) => selected.includes(row.id));

  return (
    <div>
      <PageHeader
        title="Orders"
        subtitle="Every sale from Facebook, website, phone and walk-in"
        actions={
          <>
            {rows.length ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadCsv(
                    `orders-${new Date().toISOString().slice(0, 10)}.csv`,
                    rows.map((row) => ({
                      order: row.orderNumber,
                      date: row.orderDate,
                      customer: row.customerName,
                      phone: row.customerPhone,
                      channel: row.channel?.name ?? '',
                      items: row.itemCount,
                      status: row.status,
                      total: row.totalAmount,
                      cod: row.codAmount,
                      courier: row.latestBooking?.consignmentId ?? '',
                      settlement: row.courierSettlementStatus,
                    })),
                  )
                }
              >
                <Download className="h-4 w-4" /> CSV
              </Button>
            ) : null}
            {can('courier.book') && selected.length ? (
              <Button size="sm" variant="secondary" loading={bulkBook.isPending} onClick={() => bulkBook.mutate()}>
                Book {selected.length} with courier
              </Button>
            ) : null}
            {can('order.create') ? (
              <Link href="/orders/new">
                <Button size="sm">
                  <Plus className="h-4 w-4" /> New order
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center">
          {selected.length ? <p className="text-xs text-muted-foreground">{selected.length} selected</p> : null}
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Order number, customer, phone or SKU…"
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
            {STATUSES.map((entry) => (
              <option key={entry} value={entry}>
                {entry.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
        </div>

        <div className="px-3 pb-3">
          <InlineError message={bulkError} />
        </div>
        {query.isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No orders found"
            description={search || status ? 'Try a different search or status.' : 'Create the first order to get started.'}
            icon={<ShoppingBag className="h-5 w-5" />}
            action={
              can('order.create') ? (
                <Link href="/orders/new">
                  <Button size="sm">New order</Button>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="w-8">
                    <input
                      type="checkbox"
                      aria-label="Select confirmed orders"
                      checked={allSelected}
                      onChange={(event) =>
                        setSelected(event.target.checked ? bookable.map((row) => row.id) : [])
                      }
                    />
                  </th>
                  <th>Order</th>
                  <th>Customer</th>
                  <th className="hide-mobile">Channel</th>
                  <th>Status</th>
                  <th className="hide-mobile">Courier</th>
                  <th className="text-right">Total</th>
                  <th className="text-right hide-mobile">COD</th>
                  <th>Settlement</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-accent/40">
                    <td>
                      {row.status === 'CONFIRMED' ? (
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.orderNumber}`}
                          checked={selected.includes(row.id)}
                          onChange={(event) =>
                            setSelected((current) =>
                              event.target.checked ? [...current, row.id] : current.filter((id) => id !== row.id),
                            )
                          }
                        />
                      ) : null}
                    </td>
                    <td>
                      <Link href={`/orders/${row.id}`} className="font-medium text-primary">
                        {row.orderNumber}
                      </Link>
                      <p className="text-xs text-muted-foreground">{formatDate(row.orderDate)}</p>
                    </td>
                    <td>
                      <p className="font-medium">{row.customerName}</p>
                      <p className="num text-xs text-muted-foreground">{row.customerPhone}</p>
                    </td>
                    <td className="hide-mobile text-sm text-muted-foreground">{row.channel?.name ?? '—'}</td>
                    <td>
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="hide-mobile">
                      {row.latestBooking ? (
                        <div className="text-xs">
                          <p className="font-mono">{row.latestBooking.consignmentId ?? '—'}</p>
                          <StatusBadge status={row.latestBooking.status} className="mt-1" />
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Not booked</span>
                      )}
                    </td>
                    <td className="num text-right">{formatMoney(row.totalAmount)}</td>
                    <td className="num text-right hide-mobile">{formatMoney(row.codAmount)}</td>
                    <td>
                      <StatusBadge status={row.courierSettlementStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {query.data ? (
          <Pagination
            page={query.data.meta.page}
            totalPages={query.data.meta.totalPages}
            total={query.data.meta.total}
            onChange={setPage}
          />
        ) : null}
      </Card>
    </div>
  );
}
