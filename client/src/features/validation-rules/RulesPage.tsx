import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, ChevronDown, ChevronRight, History, Pencil, Play, PlayCircle, Plus, Search, ShieldCheck, Trash2, XCircle, AlertCircle } from 'lucide-react';
import type { RuleExecution, RuleType, ValidationRule } from '@drvf/shared';
import { api, errorMessage } from '@/lib/api';
import { ENTITY_META, RULE_META } from '@/lib/constants';
import { cn, fmtDateTime, fmtNumber, fmtRelative, fmtShortDate, fmtValue } from '@/lib/utils';
import { queryKeys, useDataSources } from '@/hooks/queries';
import { useAuth } from '@/features/auth/AuthContext';
import { axisProps, ChartTooltip } from '@/components/charts/ChartTooltip';
import {
  Badge, Button, Card, ConfirmDialog, Drawer, EmptyState, ErrorState, Input, PageHeader, Select, SeverityBadge, Spinner, Switch, Table, TableSkeleton, Tabs, Td, Th, THead, TRow,
} from '@/components/ui';
import { RuleForm } from './RuleForm';

function ExecStatus({ status }: { status?: RuleExecution['status'] }) {
  if (!status) return <Badge>Never run</Badge>;
  if (status === 'passed') return <Badge tone="success" icon={<CheckCircle2 className="size-3" />}>Passed</Badge>;
  if (status === 'failed') return <Badge tone="danger" icon={<XCircle className="size-3" />}>Failed</Badge>;
  return <Badge tone="warning" icon={<AlertCircle className="size-3" />}>Error</Badge>;
}

function ExecutionRow({ e, showRule }: { e: RuleExecution; showRule?: boolean }) {
  const [open, setOpen] = useState(false);
  const expandable = e.samples.length > 0 || !!e.errorMessage;
  return (
    <>
      <TRow onClick={expandable ? () => setOpen((o) => !o) : undefined}>
        <Td className="w-6 pr-0">{expandable && (open ? <ChevronDown className="size-4 text-fg-subtle" /> : <ChevronRight className="size-4 text-fg-subtle" />)}</Td>
        <Td className="whitespace-nowrap">{fmtDateTime(e.executedAt)}</Td>
        {showRule && <Td><div className="font-medium">{e.ruleName}</div><div className="text-xs text-fg-subtle">{RULE_META[e.ruleType].label}</div></Td>}
        <Td><ExecStatus status={e.status} /></Td>
        <Td className="text-right tabular-nums">{fmtNumber(e.recordsScanned)}</Td>
        <Td className={cn('text-right font-semibold tabular-nums', e.failedRecords > 0 && 'text-danger')}>{fmtNumber(e.failedRecords)}</Td>
        <Td className="text-right text-fg-muted tabular-nums">{e.durationMs} ms</Td>
        <Td className="text-fg-muted">{e.executedBy}</Td>
      </TRow>
      {open && (
        <tr className="bg-surface-2/50">
          <td colSpan={showRule ? 8 : 7} className="px-6 py-4">
            {e.errorMessage ? <div className="text-sm text-warning">{e.errorMessage}</div> : (
              <div className="overflow-hidden rounded-xl border border-border bg-surface">
                <Table>
                  <THead><tr><Th>Record</Th><Th>Field</Th><Th>Value</Th><Th>Reason</Th></tr></THead>
                  <tbody>
                    {e.samples.map((s, i) => (
                      <TRow key={i}>
                        <Td className="font-mono text-xs">{s.recordKey}</Td>
                        <Td className="font-mono text-xs">{s.field}</Td>
                        <Td className="font-mono text-xs text-danger">{fmtValue(s.value)}</Td>
                        <Td className="text-xs text-fg-muted">{s.reason}</Td>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function HistoryDrawer({ rule, onClose }: { rule: ValidationRule | null; onClose: () => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.executions(rule?.id),
    queryFn: () => api.get<RuleExecution[]>('/rules/executions', { ruleId: rule!.id, limit: 60 }),
    enabled: !!rule,
  });
  const chart = useMemo(() => [...(data ?? [])].reverse().slice(-30).map((e) => ({ date: e.executedAt, failed: e.failedRecords })), [data]);
  return (
    <Drawer open={!!rule} onClose={onClose} size="xl" title={rule?.name ?? ''} description={rule && <>{RULE_META[rule.type].label} · <span className="font-mono">{rule.entity}.{rule.field}</span></>}>
      {isLoading ? <Spinner className="py-20" label="Loading history…" /> : error ? <ErrorState error={error} /> : !data?.length ? (
        <EmptyState icon={<History />} title="No executions yet" description="Run the rule to start building its history." />
      ) : (
        <div className="space-y-5">
          <Card className="p-5">
            <div className="mb-3 text-sm font-semibold">Failed records — last {chart.length} runs</div>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ left: -24, right: 4 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="date" tickFormatter={fmtShortDate} {...axisProps} minTickGap={20} />
                  <YAxis {...axisProps} allowDecimals={false} />
                  <Tooltip content={<ChartTooltip labelFormatter={fmtDateTime} />} cursor={{ fill: 'var(--surface-2)' }} />
                  <Bar dataKey="failed" name="Failed records" fill="var(--danger)" radius={[4, 4, 0, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <Table>
              <THead><tr><Th /><Th>Executed</Th><Th>Status</Th><Th className="text-right">Scanned</Th><Th className="text-right">Failed</Th><Th className="text-right">Duration</Th><Th>By</Th></tr></THead>
              <tbody>{data.map((e) => <ExecutionRow key={e.id} e={e} />)}</tbody>
            </Table>
          </Card>
        </div>
      )}
    </Drawer>
  );
}

function AllExecutions() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.executions(),
    queryFn: () => api.get<RuleExecution[]>('/rules/executions', { limit: 150 }),
  });
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <TableSkeleton rows={10} cols={6} />;
  return (
    <Table>
      <THead><tr><Th /><Th>Executed</Th><Th>Rule</Th><Th>Status</Th><Th className="text-right">Scanned</Th><Th className="text-right">Failed</Th><Th className="text-right">Duration</Th><Th>By</Th></tr></THead>
      <tbody>{data?.map((e) => <ExecutionRow key={e.id} e={e} showRule />)}</tbody>
    </Table>
  );
}

export default function RulesPage() {
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const [view, setView] = useState<'rules' | 'history'>('rules');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | RuleType>('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ValidationRule>();
  const [deleting, setDeleting] = useState<ValidationRule>();
  const [history, setHistory] = useState<ValidationRule | null>(null);
  const [runningId, setRunningId] = useState<string>();

  const { data: rules, isLoading, error, refetch } = useQuery({ queryKey: queryKeys.rules, queryFn: () => api.get<ValidationRule[]>('/rules') });
  const { data: sources } = useDataSources();
  const sourceName = (id: string) => sources?.find((s) => s.id === id)?.name.split(' — ')[0] ?? '…';

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: queryKeys.rules });
    qc.invalidateQueries({ queryKey: ['executions'] });
    qc.invalidateQueries({ queryKey: ['issues'] });
    qc.invalidateQueries({ queryKey: queryKeys.dashboard });
  };

  const toggle = useMutation({
    mutationFn: (r: ValidationRule) => api.patch<ValidationRule>(`/rules/${r.id}/toggle`, { enabled: !r.enabled }),
    onMutate: async (r) => {
      await qc.cancelQueries({ queryKey: queryKeys.rules });
      const prev = qc.getQueryData<ValidationRule[]>(queryKeys.rules);
      qc.setQueryData<ValidationRule[]>(queryKeys.rules, (old) => old?.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)));
      return { prev };
    },
    onError: (err, _r, ctx) => { qc.setQueryData(queryKeys.rules, ctx?.prev); toast.error(errorMessage(err)); },
    onSuccess: (r) => toast.success(`Rule ${r.enabled ? 'enabled' : 'disabled'}`),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.rules }),
  });

  const run = useMutation({
    mutationFn: (r: ValidationRule) => { setRunningId(r.id); return api.post<{ execution: RuleExecution; issuesCreated: number }>(`/rules/${r.id}/run`); },
    onSuccess: ({ execution: e, issuesCreated }) => {
      invalidate();
      const msg = `${e.ruleName}: ${fmtNumber(e.recordsScanned)} scanned, ${e.failedRecords} failed${issuesCreated ? ` · ${issuesCreated} new exception(s)` : ''}`;
      if (e.status === 'passed') toast.success(msg); else if (e.status === 'failed') toast.warning(msg); else toast.error(e.errorMessage ?? 'Execution error');
    },
    onError: (err) => toast.error(errorMessage(err)),
    onSettled: () => setRunningId(undefined),
  });

  const runAll = useMutation({
    mutationFn: () => api.post<{ executed: number; failed: number; issuesCreated: number }>('/rules/run-all'),
    onSuccess: (r) => { invalidate(); toast.success(`Executed ${r.executed} rules — ${r.failed} with violations, ${r.issuesCreated} new exceptions`); },
  });

  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/rules/${id}`),
    onSuccess: () => { invalidate(); toast.success('Rule deleted'); setDeleting(undefined); },
  });

  const filtered = (rules ?? []).filter((r) => (!typeFilter || r.type === typeFilter) && `${r.name} ${r.field} ${r.entity}`.toLowerCase().includes(search.toLowerCase()));
  const enabled = rules?.filter((r) => r.enabled).length ?? 0;
  const failing = rules?.filter((r) => r.enabled && r.lastStatus === 'failed').length ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Data Quality"
        title="Validation Rules"
        description="Define reusable checks that continuously validate records in each data source."
        actions={canWrite && (
          <>
            <Button variant="secondary" icon={<PlayCircle className="size-4" />} loading={runAll.isPending} onClick={() => runAll.mutate()}>Run all enabled</Button>
            <Button icon={<Plus className="size-4" />} onClick={() => { setEditing(undefined); setFormOpen(true); }}>New rule</Button>
          </>
        )}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Total rules', rules?.length ?? '—', 'text-fg'],
          ['Enabled', enabled, 'text-primary'],
          ['Failing', failing, 'text-danger'],
          ['Passing', enabled - failing, 'text-success'],
        ].map(([label, value, color]) => (
          <Card key={label as string} glass className="px-5 py-4">
            <div className="text-xs text-fg-muted">{label}</div>
            <div className={cn('mt-1 text-2xl font-bold tabular-nums', color as string)}>{value}</div>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <Tabs value={view} onChange={setView} items={[{ value: 'rules', label: 'Rules', icon: <ShieldCheck className="size-4" />, count: rules?.length }, { value: 'history', label: 'Execution history', icon: <History className="size-4" /> }]} />
          {view === 'rules' && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="sm:w-48"><Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as RuleType | '')} placeholder="All rule types" options={(Object.keys(RULE_META) as RuleType[]).map((t) => ({ value: t, label: RULE_META[t].label }))} /></div>
              <div className="sm:w-64"><Input icon={<Search />} placeholder="Search rules…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            </div>
          )}
        </div>

        {view === 'history' ? <AllExecutions /> : error ? <ErrorState error={error} onRetry={() => refetch()} /> : isLoading ? <TableSkeleton rows={8} cols={6} /> : filtered.length === 0 ? (
          <EmptyState icon={<ShieldCheck />} title="No rules match" description="Adjust your filters or create a new validation rule." />
        ) : (
          <Table>
            <THead>
              <tr><Th>Rule</Th><Th>Type</Th><Th>Target</Th><Th>Severity</Th><Th>Last run</Th><Th>Enabled</Th><Th className="text-right">Actions</Th></tr>
            </THead>
            <tbody>
              {filtered.map((r) => {
                const meta = RULE_META[r.type];
                return (
                  <TRow key={r.id} className={cn(!r.enabled && 'opacity-60')}>
                    <Td className="max-w-xs">
                      <div className="font-semibold">{r.name}</div>
                      <div className="truncate text-xs text-fg-muted">{r.description}</div>
                    </Td>
                    <Td><span className="inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap"><meta.icon className="size-4 text-primary" />{meta.label}</span></Td>
                    <Td>
                      <div className="text-[13px] whitespace-nowrap">{sourceName(r.dataSourceId)}</div>
                      <div className="font-mono text-[11px] text-fg-subtle">{ENTITY_META[r.entity].label} · {r.field}</div>
                    </Td>
                    <Td><SeverityBadge severity={r.severity} /></Td>
                    <Td>
                      <div className="flex items-center gap-2"><ExecStatus status={r.lastStatus} />{r.lastStatus === 'failed' && <span className="text-xs font-semibold text-danger">{r.lastFailedCount}</span>}</div>
                      <div className="mt-0.5 text-[11px] text-fg-subtle">{fmtRelative(r.lastRunAt)}</div>
                    </Td>
                    <Td><Switch size="sm" checked={r.enabled} disabled={!canWrite} onChange={() => toggle.mutate(r)} /></Td>
                    <Td>
                      <div className="flex justify-end gap-0.5">
                        {canWrite && <Button variant="ghost" size="icon" title="Run now" disabled={!r.enabled} loading={runningId === r.id} onClick={() => run.mutate(r)}><Play className="size-4" /></Button>}
                        <Button variant="ghost" size="icon" title="Execution history" onClick={() => setHistory(r)}><History className="size-4" /></Button>
                        {canWrite && <Button variant="ghost" size="icon" title="Edit" onClick={() => { setEditing(r); setFormOpen(true); }}><Pencil className="size-4" /></Button>}
                        {canWrite && <Button variant="ghost" size="icon" title="Delete" className="hover:text-danger" onClick={() => setDeleting(r)}><Trash2 className="size-4" /></Button>}
                      </div>
                    </Td>
                  </TRow>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <RuleForm open={formOpen} onClose={() => setFormOpen(false)} rule={editing} />
      <HistoryDrawer rule={history} onClose={() => setHistory(null)} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(undefined)}
        onConfirm={() => deleting && del.mutate(deleting.id)}
        loading={del.isPending}
        title="Delete rule?"
        message={<>Delete <b className="text-fg">{deleting?.name}</b>? Its execution history is retained for reporting.</>}
      />
    </>
  );
}
