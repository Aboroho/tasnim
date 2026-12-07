'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpenCheck, CalendarDays, RefreshCw, RotateCcw } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import { Badge, Button, Card, EmptyState, InlineError, PageHeader, TableSkeleton } from '@/components/ui';
import { formatDate, formatMoney } from '@/lib/utils';

interface AccountRow { id: string; code: string; name: string; accountType: string; isActive: boolean }
interface PeriodRow { id: string; name: string; startDate: string; endDate: string; status: string }
interface JournalRow {
  id: string; reference: string; entryDate: string; description: string; status: string; reversalOfId: string | null;
  period: { name: string; status: string };
  lines: Array<{ debit: string; credit: string; account: { code: string; name: string } }>;
}
interface EventRow { id: string; eventKey: string; eventType: string; status: string; attempts: number; lastError: string | null; createdAt: string }
interface RuleRow { id: string; eventType: string; version: number; status: string; effectiveFrom: string; effectiveTo: string | null; lines: Array<{ account: { code: string; name: string } }> }

function StateBadge({ value }: { value: string }) {
  const variant = value === 'POSTED' || value === 'OPEN' || value === 'ACTIVE' ? 'success' : value === 'FAILED' ? 'destructive' : 'muted';
  return <Badge variant={variant}>{value.replaceAll('_', ' ')}</Badge>;
}

export default function AccountingPage() {
  const { can } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [fiscalYearStart, setFiscalYearStart] = React.useState(String(new Date().getUTCFullYear()));
  const [error, setError] = React.useState<string | null>(null);
  const mayView = can(['accounting.view']);
  const mayConfigure = can(['accounting.configure']);
  const mayPost = can(['accounting.journal.post']);
  const mayCreateJournal = can(['accounting.journal.create']);

  const accounts = useQuery({ queryKey: ['accounting', 'accounts'], queryFn: () => api.get<AccountRow[]>('/accounting/accounts'), enabled: mayView });
  const periods = useQuery({ queryKey: ['accounting', 'periods'], queryFn: () => api.get<PeriodRow[]>('/accounting/periods'), enabled: mayView });
  const journals = useQuery({ queryKey: ['accounting', 'journals'], queryFn: () => api.get<JournalRow[]>('/accounting/journals'), enabled: mayView });
  const events = useQuery({ queryKey: ['accounting', 'events'], queryFn: () => api.get<EventRow[]>('/accounting/events/pending'), enabled: mayView });
  const rules = useQuery({ queryKey: ['accounting', 'rules'], queryFn: () => api.get<RuleRow[]>('/accounting/posting-rules'), enabled: mayView });

  const refresh = React.useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['accounting'] });
  }, [queryClient]);
  const fiscalYearMutation = useMutation({
    mutationFn: () => api.post('/accounting/periods/fiscal-year', { fiscalYearStart: Number(fiscalYearStart) }),
    onSuccess: async () => { push('Fiscal year created', 'success'); await refresh(); },
    onError: (caught) => setError(errorMessage(caught)),
  });
  const postMutation = useMutation({
    mutationFn: (id: string) => api.post(`/accounting/journals/${id}/post`, {}),
    onSuccess: async () => { push('Journal posted', 'success'); await refresh(); },
    onError: (caught) => setError(errorMessage(caught)),
  });
  const reverseMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api.post(`/accounting/journals/${id}/reverse`, { reason }),
    onSuccess: async () => { push('Reversal draft created; review and post it to complete the reversal', 'success'); await refresh(); },
    onError: (caught) => setError(errorMessage(caught)),
  });
  const processMutation = useMutation({
    mutationFn: (id: string) => api.post(`/accounting/events/${id}/process`, {}),
    onSuccess: async (result: any) => {
      if (result?.status === 'PENDING_MAPPING') push('No approved rule applies; event remains pending', 'error');
      else if (result?.status === 'FAILED') push(`Event processing failed: ${result.reason ?? 'review the event details'}`, 'error');
      else push('Accounting event processed', 'success');
      await refresh();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const busy = accounts.isLoading || periods.isLoading || journals.isLoading || events.isLoading || rules.isLoading;
  const queryError = [accounts.error, periods.error, journals.error, events.error, rules.error].find(Boolean);

  if (!mayView) return <EmptyState title="Accounting access restricted" description="Only authorized Admin and Accountant users can view this workspace." />;

  return (
    <div className="space-y-6">
      <PageHeader title="Accounting" subtitle="Double-entry records and accountant-approved event mappings. Unmapped events are not posted." actions={
        <Button variant="secondary" onClick={() => void refresh()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
      } />
      {(error || queryError) && <InlineError message={error ?? errorMessage(queryError)} />}

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 font-semibold"><CalendarDays className="h-4 w-4" />Fiscal periods</div>
          {mayConfigure && <form className="mb-4 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); fiscalYearMutation.mutate(); }}>
            <label className="text-sm">Fiscal year starts in
              <input className="ml-2 w-24 rounded-md border px-3 py-2" type="number" min="2000" max="2200" value={fiscalYearStart} onChange={(event) => setFiscalYearStart(event.target.value)} />
            </label>
            <Button type="submit" disabled={fiscalYearMutation.isPending}>Create July–June year</Button>
          </form>}
          {periods.isLoading ? <TableSkeleton rows={3} /> : periods.data?.length ? <div className="space-y-2">
            {periods.data.map((period) => <div key={period.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <div><div className="font-medium">{period.name}</div><div className="text-muted-foreground">{formatDate(period.startDate)} – {formatDate(period.endDate)}</div></div><StateBadge value={period.status} />
            </div>)}
          </div> : <p className="text-sm text-muted-foreground">No accounting periods configured.</p>}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 font-semibold"><BookOpenCheck className="h-4 w-4" />Chart of accounts</div>
          {accounts.isLoading ? <TableSkeleton rows={3} /> : accounts.data?.length ? <div className="max-h-80 space-y-2 overflow-auto">
            {accounts.data.map((account) => <div key={account.id} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <div><span className="mr-2 font-mono">{account.code}</span><span>{account.name}</span></div><div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{account.accountType}</span><StateBadge value={account.isActive ? 'ACTIVE' : 'INACTIVE'} /></div>
            </div>)}
          </div> : <p className="text-sm text-muted-foreground">No chart of accounts is seeded. Configure accounts only from an accountant-approved chart.</p>}
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-3 font-semibold">Posting rules</div>
        {rules.isLoading ? <TableSkeleton rows={2} /> : rules.data?.length ? <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b text-muted-foreground"><th className="p-2">Event</th><th className="p-2">Version</th><th className="p-2">Effective window</th><th className="p-2">Accounts</th><th className="p-2">State</th></tr></thead><tbody>
          {rules.data.map((rule) => <tr key={rule.id} className="border-b last:border-0"><td className="p-2 font-mono">{rule.eventType}</td><td className="p-2">{rule.version}</td><td className="p-2">{formatDate(rule.effectiveFrom)} – {rule.effectiveTo ? formatDate(rule.effectiveTo) : 'open'}</td><td className="p-2">{rule.lines.map((line) => line.account.code).join(', ')}</td><td className="p-2"><StateBadge value={rule.status} /></td></tr>)}
        </tbody></table></div> : <p className="text-sm text-muted-foreground">No posting rules. Account mappings are not inferred or preconfigured.</p>}
        <p className="mt-3 text-xs text-muted-foreground">Rule editing/approval is API-gated; the highest active version matching an event date is applied.</p>
      </Card>

      <Card className="p-5">
        <div className="mb-3 font-semibold">Pending and failed source events</div>
        {events.isLoading ? <TableSkeleton rows={3} /> : events.data?.length ? <div className="space-y-2">
          {events.data.map((item) => <div key={item.id} className="flex flex-col justify-between gap-3 rounded-lg border p-3 md:flex-row md:items-center">
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm">{item.eventType}</span><StateBadge value={item.status} /></div><div className="mt-1 break-all text-xs text-muted-foreground">{item.eventKey}{item.lastError ? ` · ${item.lastError}` : ''}</div></div>
            {mayPost && <Button size="sm" variant="secondary" disabled={processMutation.isPending} onClick={() => processMutation.mutate(item.id)}>Process event</Button>}
          </div>)}
        </div> : <p className="text-sm text-muted-foreground">No pending accounting events.</p>}
      </Card>

      <Card className="p-5">
        <div className="mb-3 font-semibold">Recent journals</div>
        {journals.isLoading ? <TableSkeleton rows={4} /> : journals.data?.length ? <div className="space-y-2">
          {journals.data.map((journal) => <div key={journal.id} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="font-mono text-sm">{journal.reference}</div><div className="text-sm">{journal.description}</div><div className="text-xs text-muted-foreground">{formatDate(journal.entryDate)} · {journal.period.name}</div></div><StateBadge value={journal.status} /></div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{journal.lines.map((line, index) => <span key={`${journal.id}-${index}`}>{line.account.code}: Dr {formatMoney(line.debit)} / Cr {formatMoney(line.credit)}</span>)}</div>
            <div className="mt-3 flex flex-wrap gap-2">
              {mayPost && journal.status === 'DRAFT' && <Button size="sm" onClick={() => postMutation.mutate(journal.id)} disabled={postMutation.isPending}>Post journal</Button>}
              {mayCreateJournal && journal.status === 'POSTED' && !journal.reversalOfId && <Button size="sm" variant="secondary" disabled={reverseMutation.isPending} onClick={() => { const reason = window.prompt('Reason for reversing this posted journal'); if (reason?.trim()) reverseMutation.mutate({ id: journal.id, reason: reason.trim() }); }}><RotateCcw className="mr-2 h-4 w-4" />Create reversal draft</Button>}
              {journal.reversalOfId && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><RotateCcw className="h-3 w-3" />Reversal entry</span>}
            </div>
          </div>)}
        </div> : <p className="text-sm text-muted-foreground">No journals recorded.</p>}
        {mayCreateJournal && <p className="mt-3 text-xs text-muted-foreground">Manual journal creation is available through the protected API; this workspace does not yet provide journal-entry editing forms.</p>}
      </Card>
      {busy && <span className="sr-only">Loading accounting data</span>}
    </div>
  );
}
