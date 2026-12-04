import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeftRight, CalendarClock, GitCompareArrows, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import type { DataSource, ReconciliationJob, ReconciliationRun } from '@drvf/shared';
import { api } from '@/lib/api';
import { DISCREPANCY_META, ENTITY_META, SOURCE_META } from '@/lib/constants';
import { cn, fmtNumber, fmtRelative } from '@/lib/utils';
import { queryKeys, useDataSources } from '@/hooks/queries';
import { useAuth } from '@/features/auth/AuthContext';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, PageHeader, ProgressBar, Skeleton } from '@/components/ui';
import { JobForm } from './JobForm';

export function SourcePill({ label, source, align = 'left' }: { label: string; source?: DataSource; align?: 'left' | 'right' }) {
  const meta = source ? SOURCE_META[source.type] : undefined;
  return (
    <div className={cn('flex min-w-0 flex-1 items-center gap-2', align === 'right' && 'flex-row-reverse text-right')}>
      {meta && <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white', meta.gradient)}><meta.icon className="size-3.5" /></span>}
      <div className="min-w-0">
        <div className="text-[10px] font-semibold text-fg-subtle uppercase">{label}</div>
        <div className="truncate text-xs font-medium">{source?.name.split(' — ')[0] ?? '—'}</div>
      </div>
    </div>
  );
}

export function useRunJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (job: ReconciliationJob) => api.post<{ run: ReconciliationRun; issuesCreated: number }>(`/reconciliation/jobs/${job.id}/run`),
    onSuccess: ({ run, issuesCreated }) => {
      qc.invalidateQueries({ queryKey: queryKeys.jobs });
      qc.invalidateQueries({ queryKey: ['issues'] });
      qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      toast.success(`Run completed — ${run.summary.matchRate}% match rate, ${run.discrepancies.length} discrepancies${issuesCreated ? `, ${issuesCreated} new exceptions` : ''}`);
    },
  });
}

export default function JobsPage() {
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const { data: jobs, isLoading, error, refetch } = useQuery({ queryKey: queryKeys.jobs, queryFn: () => api.get<ReconciliationJob[]>('/reconciliation/jobs') });
  const { data: sources } = useDataSources();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ReconciliationJob>();
  const [deleting, setDeleting] = useState<ReconciliationJob>();
  const [runningId, setRunningId] = useState<string>();
  const runJob = useRunJob();

  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/reconciliation/jobs/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: queryKeys.jobs }); toast.success('Job deleted'); setDeleting(undefined); },
  });

  const src = (id: string) => sources?.find((s) => s.id === id);

  return (
    <>
      <PageHeader
        eyebrow="Reconciliation"
        title="Reconciliation Jobs"
        description="Compare Source A against Source B to find missing, extra, mismatched and duplicate records."
        actions={canWrite && <Button icon={<Plus className="size-4" />} onClick={() => { setEditing(undefined); setFormOpen(true); }}>New job</Button>}
      />

      {error ? <Card><ErrorState error={error} onRetry={() => refetch()} /></Card> : isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-64 rounded-[var(--radius-card)]" />)}</div>
      ) : !jobs?.length ? (
        <Card><EmptyState icon={<GitCompareArrows />} title="No reconciliation jobs" description="Create a job to compare an entity between two data sources." /></Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {jobs.map((j, idx) => {
            const a = src(j.sourceAId);
            const b = src(j.sourceBId);
            const s = j.lastSummary;
            const rate = s?.matchRate ?? 0;
            const EntityIcon = ENTITY_META[j.entity].icon;
            return (
              <Card key={j.id} interactive className="animate-fade-in flex flex-col p-5" style={{ animationDelay: `${idx * 40}ms` }}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/reconciliation/${j.id}`} className="text-[15px] font-semibold hover:text-primary">{j.name}</Link>
                    <p className="mt-0.5 line-clamp-1 text-[13px] text-fg-muted">{j.description}</p>
                  </div>
                  <Badge tone="primary" icon={<EntityIcon className="size-3" />}>{ENTITY_META[j.entity].label}</Badge>
                </div>

                <div className="mt-4 flex items-center gap-2 rounded-xl bg-surface-2/70 p-3">
                  <SourcePill label="Source A" source={a} />
                  <ArrowLeftRight className="mx-1 size-4 shrink-0 text-fg-subtle" />
                  <SourcePill label="Source B" source={b} align="right" />
                </div>

                {s ? (
                  <>
                    <div className="mt-4 flex items-end justify-between">
                      <div>
                        <div className="text-xs text-fg-muted">Match rate</div>
                        <div className={cn('text-2xl font-bold tabular-nums', rate >= 95 ? 'text-success' : rate >= 85 ? 'text-warning' : 'text-danger')}>{rate.toFixed(1)}%</div>
                      </div>
                      <div className="text-right text-xs text-fg-muted">{fmtNumber(s.matched)} matched of {fmtNumber(s.totalA)}</div>
                    </div>
                    <ProgressBar className="mt-2" value={rate} tone={rate >= 95 ? 'success' : rate >= 85 ? 'warning' : 'danger'} />
                    <div className="mt-4 grid grid-cols-4 gap-2">
                      {([['missing', s.missing], ['extra', s.extra], ['mismatch', s.mismatched], ['duplicate', s.duplicates]] as const).map(([t, v]) => (
                        <div key={t} className="rounded-xl border border-border px-2 py-2 text-center">
                          <div className="text-lg font-bold tabular-nums" style={{ color: v ? DISCREPANCY_META[t].color : undefined }}>{v}</div>
                          <div className="truncate text-[10px] text-fg-subtle">{DISCREPANCY_META[t].label}</div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="mt-4 rounded-xl border border-dashed border-border-strong py-8 text-center text-sm text-fg-muted">Not run yet</div>
                )}

                <div className="mt-auto flex items-center justify-between gap-2 pt-5">
                  <span className="flex items-center gap-1.5 text-xs text-fg-subtle"><CalendarClock className="size-3.5" />{j.schedule} · {fmtRelative(j.lastRunAt)}</span>
                  <div className="flex gap-1">
                    {canWrite && <Button variant="ghost" size="icon" title="Edit" onClick={() => { setEditing(j); setFormOpen(true); }}><Pencil className="size-4" /></Button>}
                    {canWrite && <Button variant="ghost" size="icon" title="Delete" className="hover:text-danger" onClick={() => setDeleting(j)}><Trash2 className="size-4" /></Button>}
                    <Link to={`/reconciliation/${j.id}`}><Button variant="secondary" size="sm">Differences</Button></Link>
                    {canWrite && (
                      <Button size="sm" icon={<Play className="size-3.5" />} loading={runJob.isPending && runningId === j.id} onClick={() => { setRunningId(j.id); runJob.mutate(j); }}>Run</Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <JobForm open={formOpen} onClose={() => setFormOpen(false)} job={editing} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(undefined)}
        onConfirm={() => deleting && del.mutate(deleting.id)}
        loading={del.isPending}
        title="Delete job?"
        message={<>Delete <b className="text-fg">{deleting?.name}</b> and its run history?</>}
      />
    </>
  );
}
