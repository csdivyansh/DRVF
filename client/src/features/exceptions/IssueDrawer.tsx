import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, Clock, Database, GitCompareArrows, History, MessageSquare, PlayCircle, RotateCcw, Send, ShieldCheck, UserPlus, XCircle } from 'lucide-react';
import type { AuditEntry, ExceptionIssue, IssueStatus, Severity } from '@drvf/shared';
import { api, errorMessage } from '@/lib/api';
import { ENTITY_META, SEVERITY_META } from '@/lib/constants';
import { cn, fmtDateTime, fmtRelative } from '@/lib/utils';
import { queryKeys, useDataSources, useUsers } from '@/hooks/queries';
import { useAuth } from '@/features/auth/AuthContext';
import { Avatar, Badge, Button, Drawer, ErrorState, Field, Select, SeverityBadge, Spinner, StatusBadge, Textarea } from '@/components/ui';

const ACTION_ICON: Record<string, typeof History> = {
  created: ShieldCheck, assigned: UserPlus, status_changed: PlayCircle, resolved: CheckCircle2, commented: MessageSquare, severity_changed: History,
};

function AuditTrail({ entries }: { entries: AuditEntry[] }) {
  return (
    <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[13px] before:w-px before:bg-border">
      {entries.map((a) => {
        const Icon = ACTION_ICON[a.action] ?? History;
        return (
          <li key={a.id} className="relative flex gap-3">
            <span className={cn('relative z-10 grid size-7 shrink-0 place-items-center rounded-full ring-4 ring-surface', a.action === 'resolved' ? 'bg-success-soft text-success' : a.action === 'commented' ? 'bg-info-soft text-info' : 'bg-primary-soft text-primary')}>
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-[13px]">
                <span><b>{a.actorName}</b> <span className="text-fg-muted">{a.action.replace('_', ' ')}</span></span>
                <span className="text-[11px] text-fg-subtle" title={fmtDateTime(a.timestamp)}>{fmtRelative(a.timestamp)}</span>
              </div>
              <p className={cn('mt-0.5 text-[13px] text-fg-muted', a.action === 'commented' && 'mt-1.5 rounded-xl bg-surface-2 px-3 py-2 text-fg')}>{a.details}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function IssueDrawer({ issueId, onClose }: { issueId: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { canWrite } = useAuth();
  const { data: users } = useUsers();
  const { data: sources } = useDataSources();
  const [note, setNote] = useState('');
  const [comment, setComment] = useState('');
  const [resolving, setResolving] = useState<'resolved' | 'dismissed' | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.issue(issueId ?? ''),
    queryFn: () => api.get<{ issue: ExceptionIssue; audit: AuditEntry[] }>(`/exceptions/${issueId}`),
    enabled: !!issueId,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: queryKeys.issue(issueId ?? '') });
    qc.invalidateQueries({ queryKey: ['issues'] });
    qc.invalidateQueries({ queryKey: queryKeys.dashboard });
  };

  const mutate = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => api.patch<ExceptionIssue>(`/exceptions/${issueId}/${path}`, body),
    onSuccess: (_d, v) => {
      refresh();
      if (v.path === 'status') { setResolving(null); setNote(''); }
      toast.success('Issue updated');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const addComment = useMutation({
    mutationFn: () => api.post(`/exceptions/${issueId}/comments`, { comment }),
    onSuccess: () => { setComment(''); refresh(); },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const issue = data?.issue;
  const setStatus = (status: IssueStatus, n?: string) => mutate.mutate({ path: 'status', body: { status, note: n } });
  const overdue = issue?.dueAt && issue.status !== 'resolved' && issue.status !== 'dismissed' && new Date(issue.dueAt) < new Date();
  const sourceName = sources?.find((s) => s.id === issue?.dataSourceId)?.name;

  return (
    <Drawer
      open={!!issueId}
      onClose={() => { setResolving(null); onClose(); }}
      size="lg"
      title={issue ? <span className="flex items-center gap-2"><span className="font-mono text-sm text-fg-subtle">{issue.code}</span></span> : 'Issue'}
      description={issue?.title}
      footer={issue && canWrite && !resolving && (
        <>
          {(issue.status === 'resolved' || issue.status === 'dismissed') ? (
            <Button variant="secondary" icon={<RotateCcw className="size-4" />} loading={mutate.isPending} onClick={() => setStatus('open', 'Reopened for further investigation')}>Reopen</Button>
          ) : (
            <>
              <Button variant="ghost" icon={<XCircle className="size-4" />} onClick={() => setResolving('dismissed')}>Dismiss</Button>
              {issue.status === 'open' && <Button variant="secondary" icon={<PlayCircle className="size-4" />} loading={mutate.isPending} onClick={() => setStatus('in_progress')}>Start progress</Button>}
              <Button icon={<CheckCircle2 className="size-4" />} onClick={() => setResolving('resolved')}>Resolve</Button>
            </>
          )}
        </>
      )}
    >
      {isLoading ? <Spinner className="py-20" label="Loading issue…" /> : error ? <ErrorState error={error} onRetry={() => refetch()} /> : issue && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={issue.severity} />
            <StatusBadge status={issue.status} />
            <Badge icon={issue.origin === 'validation' ? <ShieldCheck className="size-3" /> : <GitCompareArrows className="size-3" />}>{issue.origin === 'validation' ? 'Validation' : 'Reconciliation'}</Badge>
            {overdue && <Badge tone="danger" icon={<Clock className="size-3" />}>Overdue</Badge>}
          </div>

          <p className="text-sm leading-relaxed text-fg-muted">{issue.description}</p>

          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border text-[13px]">
            {[
              ['Entity', ENTITY_META[issue.entity].label],
              ['Record key', <span key="k" className="font-mono font-semibold">{issue.recordKey}</span>],
              ['Data source', <span key="s" className="flex items-center gap-1.5"><Database className="size-3.5 text-fg-subtle" />{sourceName ?? '—'}</span>],
              ['Raised', fmtDateTime(issue.createdAt)],
              ['Due', <span key="d" className={cn(overdue && 'font-semibold text-danger')}>{fmtDateTime(issue.dueAt)}</span>],
              ['Resolved', fmtDateTime(issue.resolvedAt)],
            ].map(([k, v]) => (
              <div key={k as string} className="bg-surface px-4 py-3">
                <dt className="text-[11px] text-fg-subtle uppercase">{k}</dt>
                <dd className="mt-0.5">{v}</dd>
              </div>
            ))}
          </dl>

          {issue.resolution && (
            <div className="rounded-2xl border border-success/20 bg-success-soft p-4 text-sm">
              <div className="mb-1 font-semibold text-success">Resolution</div>
              <p className="text-fg">{issue.resolution}</p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Assignee">
              <Select
                value={issue.assigneeId ?? ''}
                disabled={!canWrite || mutate.isPending}
                placeholder="Unassigned"
                onChange={(e) => mutate.mutate({ path: 'assign', body: { assigneeId: e.target.value || null } })}
                options={(users ?? []).filter((u) => u.role !== 'viewer').map((u) => ({ value: u.id, label: `${u.name} — ${u.title}` }))}
              />
            </Field>
            <Field label="Severity">
              <Select
                value={issue.severity}
                disabled={!canWrite || mutate.isPending}
                onChange={(e) => mutate.mutate({ path: 'severity', body: { severity: e.target.value as Severity } })}
                options={(Object.keys(SEVERITY_META) as Severity[]).map((s) => ({ value: s, label: SEVERITY_META[s].label }))}
              />
            </Field>
          </div>

          {resolving && (
            <div className="animate-fade-in rounded-2xl border border-primary/30 bg-primary-soft/50 p-4">
              <Field label={resolving === 'resolved' ? 'Resolution note' : 'Reason for dismissal'} required>
                <Textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder={resolving === 'resolved' ? 'Describe the corrective action taken in the source system…' : 'e.g. Known difference — accepted by Finance'} />
              </Field>
              <div className="mt-3 flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setResolving(null)}>Cancel</Button>
                <Button size="sm" disabled={!note.trim()} loading={mutate.isPending} onClick={() => setStatus(resolving, note.trim())}>
                  {resolving === 'resolved' ? 'Mark resolved' : 'Dismiss issue'}
                </Button>
              </div>
            </div>
          )}

          <div>
            <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold"><History className="size-4 text-primary" /> Audit trail</h3>
            {canWrite && (
              <div className="mb-5 flex gap-2">
                <Textarea className="min-h-0" rows={1} placeholder="Add a comment…" value={comment} onChange={(e) => setComment(e.target.value)} />
                <Button size="icon" className="size-10" aria-label="Post comment" disabled={!comment.trim()} loading={addComment.isPending} onClick={() => addComment.mutate()}><Send className="size-4" /></Button>
              </div>
            )}
            <AuditTrail entries={data.audit} />
          </div>
        </div>
      )}
    </Drawer>
  );
}

export function AssigneeCell({ assigneeId }: { assigneeId?: string }) {
  const { data: users } = useUsers();
  const u = users?.find((x) => x.id === assigneeId);
  if (!u) return <span className="text-xs text-fg-subtle italic">Unassigned</span>;
  return <span className="flex items-center gap-2 text-[13px] whitespace-nowrap"><Avatar name={u.name} color={u.avatarColor} size="xs" />{u.name}</span>;
}
