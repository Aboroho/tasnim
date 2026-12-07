'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, ChevronRight, DownloadCloud, RefreshCw, Search } from 'lucide-react';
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

interface SettlementRow {
  id: string;
  reference: string;
  paymentId: string;
  status: string;
  settlementDate: string | null;
  collectedTotal: string;
  courierChargeTotal: string;
  returnChargeTotal: string;
  otherDeductionTotal: string;
  netPayableTotal: string;
  matchedLineCount: number;
  unmatchedLineCount: number;
  conflictLineCount: number;
  confirmedAt: string | null;
  provider: { code: string; name: string };
  _count?: { lines: number; allocations: number };
}

interface SettlementLine {
  id: string;
  invoice: string | null;
  consignmentId: string | null;
  trackingCode: string | null;
  collectedAmount: string;
  deliveryCharge: string;
  returnCharge: string;
  otherDeduction: string;
  netPayable: string;
  matchStatus: string;
  matchReason: string | null;
  order: { id: string; orderNumber: string; customerName: string; status: string; totalAmount: string } | null;
  allocations: Array<{ id: string; isActive: boolean; confirmedAt: string | null; supersededAt: string | null }>;
}

interface SettlementDetail extends SettlementRow {
  lines: SettlementLine[];
  corrections: Array<{ id: string; reason: string; correctedAt: string }>;
  snapshots: Array<{ id: string; version: number; fetchedAt: string | null }>;
}

export default function SettlementsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [fetchOpen, setFetchOpen] = React.useState(false);
  const [paymentId, setPaymentId] = React.useState('');
  const [providerCode, setProviderCode] = React.useState('steadfast');
  const [syncPage, setSyncPage] = React.useState(1);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [expandedPaymentId, setExpandedPaymentId] = React.useState<string | null>(null);
  const [allowUnmatched, setAllowUnmatched] = React.useState(false);
  const [ignoreReason, setIgnoreReason] = React.useState('');
  const [ignoringLine, setIgnoringLine] = React.useState<SettlementLine | null>(null);
  const [correctingLine, setCorrectingLine] = React.useState<SettlementLine | null>(null);
  const [correctionForm, setCorrectionForm] = React.useState({ reason: '', collectedAmount: '', deliveryCharge: '', returnCharge: '', otherDeduction: '' });

  React.useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === '#add-payment') {
        setFetchOpen(true);
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, []);

  const listQuery = useQuery({
    queryKey: ['settlements', page, search, status],
    queryFn: () => api.page<SettlementRow>('/settlements', { page, pageSize: 20, search: search || undefined, status: status || undefined }),
  });
  const detailQuery = useQuery({
    queryKey: ['settlement', detailId],
    queryFn: () => api.get<SettlementDetail>(`/settlements/${detailId}`),
    enabled: Boolean(detailId),
  });
  const expandedPaymentQuery = useQuery({
    queryKey: ['settlement-expanded', expandedPaymentId],
    queryFn: () => api.get<SettlementDetail>(`/settlements/${expandedPaymentId}`),
    enabled: Boolean(expandedPaymentId),
  });

  const invalidate = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['settlements'] }),
      queryClient.invalidateQueries({ queryKey: ['settlement'] }),
      queryClient.invalidateQueries({ queryKey: ['orders'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  }, [queryClient]);

  const syncMutation = useMutation({
    mutationFn: () => api.post<{ received: number; created: number; alreadyExisting: number; updated: number; failed: number; page: number }>(`/settlements/sync?page=${syncPage}`, {}),
    onSuccess: async (result) => {
      push(`Page ${result.page} synced · ${result.created} new, ${result.updated} updated, ${result.alreadyExisting} unchanged, ${result.failed} failed`, result.failed ? 'error' : 'success');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const fetchMutation = useMutation({
    mutationFn: () =>
      api.post<{ changed: boolean; snapshotVersion: number; settlement: SettlementRow }>('/settlements/fetch', { paymentId, providerCode }),
    onSuccess: async (result) => {
      push(result.changed ? 'Payment fetched — review before confirming' : 'Payment unchanged since last fetch', 'success');
      setFetchOpen(false);
      setPaymentId('');
      await invalidate();
      setDetailId(result.settlement.id);
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const confirmMutation = useMutation({
    mutationFn: () => api.post(`/settlements/${detailId}/confirm`, { allowUnmatched }),
    onSuccess: async () => {
      push('Settlement confirmed', 'success');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const correctMutation = useMutation({
    mutationFn: () =>
      api.post(`/settlements/${detailId}/corrections`, {
        reason: correctionForm.reason,
        lines: [
          {
            lineId: correctingLine!.id,
            ...(correctionForm.collectedAmount ? { collectedAmount: correctionForm.collectedAmount } : {}),
            ...(correctionForm.deliveryCharge ? { deliveryCharge: correctionForm.deliveryCharge } : {}),
            ...(correctionForm.returnCharge ? { returnCharge: correctionForm.returnCharge } : {}),
            ...(correctionForm.otherDeduction ? { otherDeduction: correctionForm.otherDeduction } : {}),
          },
        ],
      }),
    onSuccess: async () => {
      push('Settlement corrected', 'success');
      setCorrectingLine(null);
      setCorrectionForm({ reason: '', collectedAmount: '', deliveryCharge: '', returnCharge: '', otherDeduction: '' });
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const ignoreMutation = useMutation({
    mutationFn: () => api.post(`/settlements/lines/${ignoringLine!.id}/remove`, { reason: ignoreReason }),
    onSuccess: async () => {
      push('Line ignored', 'success');
      setIgnoringLine(null);
      setIgnoreReason('');
      await invalidate();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const rows = listQuery.data?.items ?? [];
  const detail = detailQuery.data;

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="Courier payment batches · review order matches before confirming allocations"
        actions={can('settlement.fetch') ? <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Provider payment page number" title="Provider payment page number" type="number" min={1} max={100} value={syncPage} onChange={(event) => setSyncPage(Math.max(1, Math.min(100, Number(event.target.value) || 1)))} className="h-9 w-20" />
          <Button size="sm" variant="outline" loading={syncMutation.isPending} onClick={() => syncMutation.mutate()}><RefreshCw className="h-4 w-4" /> Sync page</Button>
          <Button size="sm" onClick={() => setFetchOpen(true)}><DownloadCloud className="h-4 w-4" /> Add payment ID</Button>
        </div> : null}
      />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Reference or payment ID…" className="pl-9" />
        </div>
        <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="sm:w-44">
          <option value="">All statuses</option>
          {['DRAFT', 'PREVIEWED', 'CONFIRMED', 'PARTIALLY_MATCHED', 'CORRECTED', 'FAILED'].map((option) => (
            <option key={option} value={option}>{titleCase(option)}</option>
          ))}
        </Select>
      </div>

      <InlineError message={error} />

      <Card>
        {listQuery.isLoading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No settlements"
            description="Fetch a Steadfast payment ID to preview its lines and match them to orders."
            icon={<DownloadCloud className="h-5 w-5" />}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr><th className="w-10"><span className="sr-only">Expand</span></th><th>Payment</th><th>Provider</th><th className="text-right">Collected</th><th className="text-right">Net payable</th><th>Order matches</th><th>Status</th><th className="text-right">Actions</th></tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const expanded = expandedPaymentId === row.id;
                  const expandedDetail = expandedPaymentQuery.data?.id === row.id ? expandedPaymentQuery.data : undefined;
                  return <React.Fragment key={row.id}>
                    <tr>
                      <td><button type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} payment ${row.paymentId}`} aria-expanded={expanded} onClick={() => setExpandedPaymentId(expanded ? null : row.id)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent">{expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button></td>
                      <td><p className="font-mono text-xs">{row.paymentId}</p><p className="text-[11px] text-muted-foreground">{row.reference} · {row.settlementDate ? formatDate(row.settlementDate) : 'No date'}</p></td>
                      <td className="text-xs">{row.provider.name}</td>
                      <td className="num text-right">{formatMoney(row.collectedTotal)}</td>
                      <td className="num text-right font-medium">{formatMoney(row.netPayableTotal)}</td>
                      <td><div className="flex flex-wrap gap-1 text-[10px]"><Badge variant="success">{row.matchedLineCount} matched</Badge>{row.unmatchedLineCount ? <Badge variant="warning">{row.unmatchedLineCount} unmatched</Badge> : null}{row.conflictLineCount ? <Badge variant="destructive">{row.conflictLineCount} conflict</Badge> : null}</div></td>
                      <td><StatusBadge status={row.status} /></td>
                      <td className="text-right"><Button size="sm" variant="ghost" onClick={() => setDetailId(row.id)}>Review</Button></td>
                    </tr>
                    {expanded ? <tr><td colSpan={8} className="!p-0"><div className="variant-panel border-y bg-secondary/35 px-4 py-3">
                      {expandedPaymentQuery.isLoading ? <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground"><span className="loading-dot" /> Loading associated orders…</div> : expandedPaymentQuery.isError ? <p className="py-2 text-sm text-destructive">Could not load associated orders.</p> : expandedDetail?.lines.length ? <>
                        <div className="mb-2 flex items-center justify-between"><p className="text-xs font-semibold">Payment order records ({expandedDetail.lines.length})</p><Button size="sm" variant="outline" onClick={() => setDetailId(row.id)}>Open full reconciliation</Button></div>
                        <div className="overflow-x-auto rounded-xl border bg-card"><table className="data-table child-table"><thead><tr><th>Order / provider reference</th><th>Customer</th><th>Match result</th><th className="text-right">Collected</th><th className="text-right">Net payable</th></tr></thead><tbody>{expandedDetail.lines.map((line) => <tr key={line.id}><td><p className="font-mono text-xs">{line.order?.orderNumber ?? line.invoice ?? line.trackingCode ?? 'Unmatched provider line'}</p><p className="text-[10px] text-muted-foreground">{line.consignmentId ?? line.trackingCode ?? 'No tracking reference'}</p></td><td>{line.order?.customerName ?? 'No matched customer'}</td><td><StatusBadge status={line.matchStatus} /></td><td className="num text-right">{formatMoney(line.collectedAmount)}</td><td className="num text-right">{formatMoney(line.netPayable)}</td></tr>)}</tbody></table></div>
                      </> : <div className="py-3 text-sm text-muted-foreground">No order records have been fetched for this payment yet.</div>}
                    </div></td></tr> : null}
                  </React.Fragment>;
                })}
              </tbody>
            </table>
          </div>
        )}
        {listQuery.data ? (
          <Pagination page={listQuery.data.meta.page} totalPages={listQuery.data.meta.totalPages} total={listQuery.data.meta.total} onChange={setPage} />
        ) : null}
      </Card>

      <Dialog open={fetchOpen} onOpenChange={setFetchOpen}>
        <DialogContent title="Fetch courier payment" description="Fetches by Payment ID and stores an immutable provider snapshot. Re-fetching an unchanged payload is idempotent.">
          <div className="space-y-3">
            <Field label="Payment ID">
              <Input value={paymentId} onChange={(event) => setPaymentId(event.target.value)} placeholder="e.g. 987654" />
            </Field>
            <Field label="Provider">
              <Select value={providerCode} onChange={(event) => setProviderCode(event.target.value)}>
                <option value="steadfast">Steadfast</option>
              </Select>
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setFetchOpen(false)}>Cancel</Button>
              <Button loading={fetchMutation.isPending} disabled={!paymentId} onClick={() => fetchMutation.mutate()}>
                Fetch
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent
          title={detail ? `${detail.reference} · ${detail.status}` : 'Settlement'}
          description={detail ? `${detail.provider.name} payment ${detail.paymentId}` : undefined}
          className="max-w-3xl"
        >
          {!detail ? (
            <TableSkeleton rows={5} cols={4} />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                <Total label="Collected" value={detail.collectedTotal} />
                <Total label="Delivery" value={detail.courierChargeTotal} />
                <Total label="Returns" value={detail.returnChargeTotal} />
                <Total label="Deductions" value={detail.otherDeductionTotal} />
                <Total label="Net payable" value={detail.netPayableTotal} strong />
              </div>

              <div className="max-h-72 overflow-auto rounded-xl border">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Order / invoice</th>
                      <th className="text-right">Collected</th>
                      <th className="text-right">Charges</th>
                      <th className="text-right">Net</th>
                      <th>Match</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {detail.lines.map((line) => (
                      <tr key={line.id}>
                        <td>
                          <p className="font-mono text-[11px]">{line.order?.orderNumber ?? line.invoice ?? '—'}</p>
                          <p className="text-[10px] text-muted-foreground">{line.trackingCode ?? line.consignmentId ?? 'No tracking'}</p>
                        </td>
                        <td className="num text-right">{formatMoney(line.collectedAmount)}</td>
                        <td className="num text-right">{formatMoney(String(Number(line.deliveryCharge) + Number(line.returnCharge) + Number(line.otherDeduction)))}</td>
                        <td className="num text-right">{formatMoney(line.netPayable)}</td>
                        <td>
                          <StatusBadge status={line.matchStatus} />
                          {line.matchReason ? <p className="text-[10px] text-muted-foreground">{line.matchReason}</p> : null}
                        </td>
                        <td className="text-right">
                          {can('settlement.correct') ? (
                            <div className="flex justify-end gap-1">
                              {['CONFIRMED', 'CORRECTED', 'PARTIALLY_MATCHED'].includes(detail.status) ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setCorrectingLine(line);
                                    setCorrectionForm({
                                      reason: '',
                                      collectedAmount: '',
                                      deliveryCharge: '',
                                      returnCharge: '',
                                      otherDeduction: '',
                                    });
                                    setError(null);
                                  }}
                                >
                                  Correct
                                </Button>
                              ) : (
                                <Button size="sm" variant="ghost" onClick={() => setIgnoringLine(line)}>
                                  Ignore
                                </Button>
                              )}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {detail.status === 'CONFIRMED' ? (
                <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Confirmed {detail.confirmedAt ? formatDate(detail.confirmedAt, true) : ''} — order settlement fields are locked.
                </p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/60 p-3">
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={allowUnmatched} onChange={(event) => setAllowUnmatched(event.target.checked)} />
                    Allow unmatched lines
                  </label>
                  <Button
                    size="sm"
                    loading={confirmMutation.isPending}
                    disabled={!can('settlement.confirm')}
                    onClick={() => confirmMutation.mutate()}
                  >
                    Confirm settlement
                  </Button>
                </div>
              )}

              {detail.corrections.length ? (
                <div>
                  <p className="mb-1 text-xs font-semibold">Corrections</p>
                  {detail.corrections.map((correction) => (
                    <p key={correction.id} className="text-[11px] text-muted-foreground">
                      {formatDate(correction.correctedAt, true)} · {correction.reason}
                    </p>
                  ))}
                </div>
              ) : null}
              <InlineError message={error} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(correctingLine)} onOpenChange={(open) => !open && setCorrectingLine(null)}>
        <DialogContent
          title="Correct settlement line"
          description={correctingLine ? `${correctingLine.order?.orderNumber ?? correctingLine.invoice ?? 'Line'} — original amounts are preserved in the audit trail` : undefined}
        >
          <div className="space-y-3">
            <Field label="Reason">
              <Textarea value={correctionForm.reason} onChange={(event) => setCorrectionForm({ ...correctionForm, reason: event.target.value })} placeholder="Why the provider figures were wrong" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Collected">
                <Input inputMode="decimal" value={correctionForm.collectedAmount} onChange={(event) => setCorrectionForm({ ...correctionForm, collectedAmount: event.target.value })} placeholder={correctingLine?.collectedAmount ?? ''} />
              </Field>
              <Field label="Delivery charge">
                <Input inputMode="decimal" value={correctionForm.deliveryCharge} onChange={(event) => setCorrectionForm({ ...correctionForm, deliveryCharge: event.target.value })} placeholder={correctingLine?.deliveryCharge ?? ''} />
              </Field>
              <Field label="Return charge">
                <Input inputMode="decimal" value={correctionForm.returnCharge} onChange={(event) => setCorrectionForm({ ...correctionForm, returnCharge: event.target.value })} placeholder={correctingLine?.returnCharge ?? ''} />
              </Field>
              <Field label="Other deduction">
                <Input inputMode="decimal" value={correctionForm.otherDeduction} onChange={(event) => setCorrectionForm({ ...correctionForm, otherDeduction: event.target.value })} placeholder={correctingLine?.otherDeduction ?? ''} />
              </Field>
            </div>
            <p className="text-[11px] text-muted-foreground">Blank fields keep their current value. Net payable is recomputed from collected minus deductions.</p>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCorrectingLine(null)}>Cancel</Button>
              <Button loading={correctMutation.isPending} disabled={correctionForm.reason.trim().length < 3} onClick={() => correctMutation.mutate()}>
                Save correction
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(ignoringLine)} onOpenChange={(open) => !open && setIgnoringLine(null)}>
        <DialogContent title="Ignore settlement line" description="Ignored lines stay in the snapshot and audit trail.">
          <Field label="Reason">
            <Textarea value={ignoreReason} onChange={(event) => setIgnoreReason(event.target.value)} />
          </Field>
          <InlineError message={error} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setIgnoringLine(null)}>Cancel</Button>
            <Button loading={ignoreMutation.isPending} disabled={ignoreReason.trim().length < 3} onClick={() => ignoreMutation.mutate()}>
              Ignore line
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`num ${strong ? 'font-semibold text-primary' : 'font-medium'}`}>{formatMoney(value)}</p>
    </div>
  );
}
