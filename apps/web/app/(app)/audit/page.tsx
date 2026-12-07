'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText, Search } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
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
  Select,
  TableSkeleton,
  Textarea,
} from '@/components/ui';
import { formatDate } from '@/lib/utils';

interface AuditRow {
  id: string;
  userId: string | null;
  userName: string | null;
  storeId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  ipAddress: string | null;
  requestId: string | null;
  createdAt: string;
}

export default function AuditPage() {
  const { me, can } = useAuth();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [entityType, setEntityType] = React.useState('');
  const [action, setAction] = React.useState('');
  const [allStores, setAllStores] = React.useState(false);
  const [selected, setSelected] = React.useState<AuditRow | null>(null);

  const query = useQuery({
    queryKey: ['audit', page, search, entityType, action, allStores, me?.activeStoreId],
    queryFn: () =>
      api.page<AuditRow>('/audit-logs', {
        page,
        pageSize: 30,
        search: search || undefined,
        entityType: entityType || undefined,
        action: action || undefined,
        allStores: allStores ? 'true' : undefined,
      }),
    enabled: can('audit.view'),
  });

  if (!can('audit.view')) {
    return <p className="text-sm text-muted-foreground">You do not have permission to view the audit trail.</p>;
  }

  const rows = query.data?.items ?? [];

  return (
    <div>
      <PageHeader title="Audit trail" subtitle="Append-only record of privileged and money/stock-affecting actions" />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Entity, user, reason or request ID…"
            className="pl-9"
          />
        </div>
        <Select
          value={entityType}
          onChange={(event) => {
            setEntityType(event.target.value);
            setPage(1);
          }}
          className="sm:w-44"
        >
          <option value="">All entities</option>
          {['Order', 'Return', 'Exchange', 'Purchase', 'Product', 'ProductVariant', 'StockAdjustment', 'StockTransfer', 'User', 'Role', 'Store', 'SystemSetting', 'CourierSettlement', 'Auth'].map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </Select>
        <Select
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(1);
          }}
          className="sm:w-40"
        >
          <option value="">All actions</option>
          {['CREATE', 'UPDATE', 'DELETE', 'ARCHIVE', 'CONFIRM', 'CANCEL', 'LOGIN', 'LOGOUT', 'CORRECT'].map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </Select>
        {me?.businessWide ? (
          <Button
            variant={allStores ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setAllStores((value) => !value);
              setPage(1);
            }}
          >
            All stores
          </Button>
        ) : null}
      </div>

      <InlineError message={query.error ? errorMessage(query.error) : null} />

      <Card>
        {query.isLoading ? (
          <TableSkeleton rows={8} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState title="No audit entries" description="Actions appear here as staff work; the trail is immutable." icon={<ScrollText className="h-5 w-5" />} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th className="hide-mobile">Reason / request</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="cursor-pointer" onClick={() => setSelected(row)}>
                    <td className="text-[11px] text-muted-foreground">{formatDate(row.createdAt, true)}</td>
                    <td className="text-xs">{row.userName ?? (row.userId ? row.userId.slice(0, 8) : 'System')}</td>
                    <td><Badge variant="outline">{row.action}</Badge></td>
                    <td className="text-xs">
                      <p className="font-medium">{row.entityType}</p>
                      {row.entityId ? <p className="font-mono text-[10px] text-muted-foreground">{row.entityId.slice(0, 8)}…</p> : null}
                    </td>
                    <td className="hide-mobile max-w-[280px] truncate text-[11px] text-muted-foreground">
                      {row.reason ?? row.requestId ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {query.data ? (
          <Pagination page={query.data.meta.page} totalPages={query.data.meta.totalPages} total={query.data.meta.total} onChange={setPage} />
        ) : null}
      </Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent
          title={selected ? `${selected.action} ${selected.entityType}` : 'Audit entry'}
          description={selected ? formatDate(selected.createdAt, true) : undefined}
          className="max-w-2xl"
        >
          {selected ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-muted-foreground">Actor</p>
                  <p>{selected.userName ?? 'System'}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Entity ID</p>
                  <p className="break-all font-mono text-[10px]">{selected.entityId ?? '—'}</p>
                </div>
                <Field label="Request ID">
                  <Input readOnly value={selected.requestId ?? '—'} className="font-mono text-[10px]" />
                </Field>
                <Field label="IP address">
                  <Input readOnly value={selected.ipAddress ?? '—'} className="font-mono text-[10px]" />
                </Field>
              </div>
              {selected.reason ? (
                <div>
                  <p className="text-muted-foreground">Reason</p>
                  <p>{selected.reason}</p>
                </div>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="mb-1 font-semibold">Before</p>
                  <Textarea readOnly className="h-56 font-mono text-[10px]" value={JSON.stringify(selected.before ?? null, null, 2)} />
                </div>
                <div>
                  <p className="mb-1 font-semibold">After</p>
                  <Textarea readOnly className="h-56 font-mono text-[10px]" value={JSON.stringify(selected.after ?? null, null, 2)} />
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
