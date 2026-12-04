import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, Flame, PlayCircle, Search, ShieldCheck, GitCompareArrows } from 'lucide-react';
import type { ExceptionIssue, Paginated, Severity } from '@drvf/shared';
import { api } from '@/lib/api';
import { ENTITY_META, SEVERITY_META } from '@/lib/constants';
import { cn, fmtRelative } from '@/lib/utils';
import { queryKeys, useUsers } from '@/hooks/queries';
import {
  Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, SeverityBadge, StatusBadge, Table, TableSkeleton, Tabs, Td, Th, THead, TRow,
} from '@/components/ui';
import { AssigneeCell, IssueDrawer } from './IssueDrawer';

type IssueList = Paginated<ExceptionIssue> & { counts: Record<string, number> };
type StatusFilter = 'active' | 'open' | 'in_progress' | 'resolved' | 'all';

export default function ExceptionsPage() {
  const [params, setParams] = useSearchParams();
  const { data: users } = useUsers();
  const [status, setStatus] = useState<StatusFilter>('active');
  const [severity, setSeverity] = useState(params.get('severity') ?? '');
  const [origin, setOrigin] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [sort, setSort] = useState('severity');
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [debounced, setDebounced] = useState(search);
  const [page, setPage] = useState(1);
  const selected = params.get('issue');

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Keep filters in sync when navigating here from global search / dashboard links
  useEffect(() => {
    const s = params.get('search');
    if (s !== null) setSearch(s);
    const sev = params.get('severity');
    if (sev !== null) setSeverity(sev);
  }, [params]);

  const query = { status, severity, origin, assigneeId, sort, search: debounced, page, pageSize: 12 };
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: queryKeys.issues(query),
    queryFn: () => api.get<IssueList>('/exceptions', query),
    placeholderData: keepPreviousData,
  });

  const openIssue = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('issue', id); else next.delete('issue');
    setParams(next, { replace: true });
  };

  const c = data?.counts;
  const stats = [
    { label: 'Open', value: c?.open, icon: AlertTriangle, cls: 'text-danger bg-danger-soft' },
    { label: 'In progress', value: c?.in_progress, icon: PlayCircle, cls: 'text-primary bg-primary-soft' },
    { label: 'Critical active', value: c?.critical, icon: Flame, cls: 'text-orange-500 bg-orange-500/10' },
    { label: 'Resolved', value: c?.resolved, icon: CheckCircle2, cls: 'text-success bg-success-soft' },
  ];

  return (
    <>
      <PageHeader eyebrow="Exception Management" title="Exceptions" description="Triage, assign and resolve data quality issues raised by validation rules and reconciliation jobs." />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} glass className="flex items-center gap-4 px-5 py-4">
            <span className={cn('grid size-11 place-items-center rounded-2xl', s.cls)}><s.icon className="size-5" /></span>
            <div>
              <div className="text-xs text-fg-muted">{s.label}</div>
              <div className="text-2xl font-bold tabular-nums">{s.value ?? '—'}</div>
            </div>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-border p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <Tabs
              value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              items={[
                { value: 'active', label: 'Active' },
                { value: 'open', label: 'Open', count: c?.open },
                { value: 'in_progress', label: 'In progress', count: c?.in_progress },
                { value: 'resolved', label: 'Resolved', count: c?.resolved },
                { value: 'all', label: 'All' },
              ]}
            />
            <div className="xl:w-80"><Input icon={<Search />} placeholder="Search code, title or record key…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Select value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }} placeholder="All severities" options={(Object.keys(SEVERITY_META) as Severity[]).map((s) => ({ value: s, label: SEVERITY_META[s].label }))} />
            <Select value={origin} onChange={(e) => { setOrigin(e.target.value); setPage(1); }} placeholder="All origins" options={[{ value: 'validation', label: 'Validation' }, { value: 'reconciliation', label: 'Reconciliation' }]} />
            <Select value={assigneeId} onChange={(e) => { setAssigneeId(e.target.value); setPage(1); }} placeholder="Any assignee" options={[{ value: 'unassigned', label: 'Unassigned' }, ...(users ?? []).filter((u) => u.role !== 'viewer').map((u) => ({ value: u.id, label: u.name }))]} />
            <Select value={sort} onChange={(e) => setSort(e.target.value)} options={[{ value: 'severity', label: 'Sort: Severity' }, { value: 'newest', label: 'Sort: Newest' }, { value: 'oldest', label: 'Sort: Oldest' }]} />
          </div>
        </div>

        {error ? <ErrorState error={error} onRetry={() => refetch()} /> : isLoading ? <TableSkeleton rows={10} cols={6} /> : !data?.items.length ? (
          <EmptyState icon={<CheckCircle2 />} title="No exceptions found" description="Nothing matches these filters. Clean data! 🎉" />
        ) : (
          <div className={cn('transition-opacity', isFetching && 'opacity-60')}>
            <Table>
              <THead><tr><Th>Issue</Th><Th>Severity</Th><Th>Status</Th><Th>Record</Th><Th>Assignee</Th><Th>Age / SLA</Th></tr></THead>
              <tbody>
                {data.items.map((i) => {
                  const overdue = i.dueAt && i.status !== 'resolved' && i.status !== 'dismissed' && new Date(i.dueAt) < new Date();
                  return (
                    <TRow key={i.id} onClick={() => openIssue(i.id)}>
                      <Td className="max-w-md">
                        <div className="flex items-start gap-2.5">
                          <span className="mt-0.5 text-fg-subtle">{i.origin === 'validation' ? <ShieldCheck className="size-4" /> : <GitCompareArrows className="size-4" />}</span>
                          <div className="min-w-0">
                            <div className="truncate font-medium">{i.title}</div>
                            <div className="font-mono text-[11px] text-fg-subtle">{i.code}</div>
                          </div>
                        </div>
                      </Td>
                      <Td><SeverityBadge severity={i.severity} /></Td>
                      <Td><StatusBadge status={i.status} /></Td>
                      <Td>
                        <div className="font-mono text-xs font-semibold">{i.recordKey}</div>
                        <div className="text-[11px] text-fg-subtle">{ENTITY_META[i.entity].label}</div>
                      </Td>
                      <Td><AssigneeCell assigneeId={i.assigneeId} /></Td>
                      <Td className="whitespace-nowrap">
                        <div className="text-[13px]">{fmtRelative(i.createdAt)}</div>
                        {overdue ? <div className="flex items-center gap-1 text-[11px] font-semibold text-danger"><Clock className="size-3" />Overdue</div>
                          : i.status === 'resolved' ? <div className="text-[11px] text-success">Resolved {fmtRelative(i.resolvedAt)}</div>
                          : <div className="text-[11px] text-fg-subtle">Due {fmtRelative(i.dueAt)}</div>}
                      </Td>
                    </TRow>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </div>
        )}
      </Card>

      <IssueDrawer issueId={selected} onClose={() => openIssue(null)} />
    </>
  );
}
