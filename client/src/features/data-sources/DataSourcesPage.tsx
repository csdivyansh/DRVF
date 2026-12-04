import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Database, Eye, MoreHorizontal, Pencil, PlugZap, Plus, Search, Trash2 } from 'lucide-react';
import type { ConnectionTestResult, DataSource, DataSourceType, EntityName } from '@drvf/shared';
import { api, errorMessage } from '@/lib/api';
import { ENTITY_META, SOURCE_META } from '@/lib/constants';
import { cn, fmtBytes, fmtNumber, fmtRelative, fmtValue } from '@/lib/utils';
import { queryKeys, useDataSources } from '@/hooks/queries';
import { useAuth } from '@/features/auth/AuthContext';
import {
  Badge, Button, Card, ConfirmDialog, Drawer, EmptyState, ErrorState, Input, PageHeader, Skeleton, Spinner, Table, Tabs, Td, Th, THead, TRow,
} from '@/components/ui';
import { DataSourceForm } from './DataSourceForm';

const STATUS_TONE = { connected: 'success', disconnected: 'neutral', error: 'danger', untested: 'warning' } as const;
const STATUS_LABEL = { connected: 'Connected', disconnected: 'Disconnected', error: 'Error', untested: 'Not tested' } as const;

function PreviewDrawer({ source, onClose }: { source: DataSource | null; onClose: () => void }) {
  const [entity, setEntity] = useState<EntityName | undefined>();
  const active = entity && source?.entities.includes(entity) ? entity : source?.entities[0];
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.sourcePreview(source?.id ?? '', active ?? ''),
    queryFn: () => api.get<{ total: number; rows: Record<string, unknown>[] }>(`/data-sources/${source!.id}/preview`, { entity: active }),
    enabled: Boolean(source && active),
  });
  const cols = data?.rows[0] ? Object.keys(data.rows[0]) : [];
  return (
    <Drawer open={!!source} onClose={onClose} size="xl" title={source?.name ?? ''} description="Preview of the first 50 records per entity">
      {source && !source.entities.length ? (
        <EmptyState title="No data available" description="Upload a file or test the connection to load entities." />
      ) : (
        <>
          <Tabs
            size="sm"
            value={active ?? 'properties'}
            onChange={(v) => setEntity(v as EntityName)}
            items={(source?.entities ?? []).map((e) => ({ value: e, label: ENTITY_META[e].label }))}
          />
          <Card className="mt-4 overflow-hidden">
            {isLoading ? <Spinner className="py-16" label="Loading records…" /> : error ? <ErrorState error={error} /> : (
              <>
                <div className="border-b border-border px-6 py-3 text-xs text-fg-muted">Showing {data?.rows.length} of {fmtNumber(data?.total)} records</div>
                <Table className="max-h-[65vh]">
                  <THead><tr>{cols.map((c) => <Th key={c} className="font-mono normal-case">{c}</Th>)}</tr></THead>
                  <tbody>
                    {data?.rows.map((r, i) => (
                      <TRow key={i}>
                        {cols.map((c) => (
                          <Td key={c} className={cn('font-mono text-xs whitespace-nowrap', (r[c] === null || r[c] === undefined) && 'text-danger')}>{fmtValue(r[c])}</Td>
                        ))}
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              </>
            )}
          </Card>
        </>
      )}
    </Drawer>
  );
}

function SourceCard({ s, onEdit, onDelete, onPreview, canWrite }: { s: DataSource; onEdit: () => void; onDelete: () => void; onPreview: () => void; canWrite: boolean }) {
  const qc = useQueryClient();
  const meta = SOURCE_META[s.type];
  const [menu, setMenu] = useState(false);
  const test = useMutation({
    mutationFn: () => api.post<ConnectionTestResult>(`/data-sources/${s.id}/test`),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: queryKeys.dataSources });
      if (r.success) toast.success(`${s.name}: connected in ${r.latencyMs} ms`);
      else toast.error(`${s.name}: ${r.message}`);
    },
  });
  const isFile = s.type === 'csv' || s.type === 'excel';

  return (
    <Card interactive className="group flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className={cn('grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-lg', meta.gradient)}><meta.icon className="size-5" /></span>
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-semibold">{s.name}</h3>
            <div className="text-xs text-fg-subtle">{meta.label}</div>
          </div>
        </div>
        {canWrite && (
          <div className="relative">
            <Button variant="ghost" size="icon" onClick={() => setMenu((m) => !m)} onBlur={() => setTimeout(() => setMenu(false), 150)} aria-label="Actions">
              <MoreHorizontal className="size-4" />
            </Button>
            {menu && (
              <div className="animate-scale-in absolute right-0 z-10 mt-1 w-40 rounded-xl border border-border bg-surface p-1 shadow-lift">
                <button className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-2" onClick={onEdit}><Pencil className="size-4" /> Edit</button>
                <button className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger-soft" onClick={onDelete}><Trash2 className="size-4" /> Delete</button>
              </div>
            )}
          </div>
        )}
      </div>
      <p className="mt-3 line-clamp-2 min-h-10 text-[13px] text-fg-muted">{s.description || 'No description provided.'}</p>

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-surface-2/70 p-3 text-xs">
        <div><div className="text-fg-subtle">Records</div><div className="mt-0.5 font-semibold tabular-nums">{fmtNumber(s.recordCount)}</div></div>
        <div><div className="text-fg-subtle">{isFile ? 'File size' : 'Endpoint'}</div><div className="mt-0.5 truncate font-mono font-medium" title={s.host}>{isFile ? fmtBytes(s.fileSize) : `${s.host}:${s.port ?? ''}`}</div></div>
        <div><div className="text-fg-subtle">{isFile ? 'File' : 'Database'}</div><div className="mt-0.5 truncate font-medium" title={s.fileName ?? s.database}>{isFile ? s.fileName ?? '—' : s.database}</div></div>
        <div><div className="text-fg-subtle">Last sync</div><div className="mt-0.5 font-medium">{fmtRelative(s.lastSyncedAt)}</div></div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {s.entities.map((e) => <Badge key={e}>{ENTITY_META[e].label}</Badge>)}
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 pt-5">
        <Badge tone={STATUS_TONE[s.status]} dot>{STATUS_LABEL[s.status]}</Badge>
        <div className="flex gap-1.5">
          <Button variant="ghost" size="sm" icon={<Eye className="size-3.5" />} onClick={onPreview} disabled={!s.entities.length}>Preview</Button>
          {canWrite && (
            <Button variant="soft" size="sm" icon={<PlugZap className="size-3.5" />} loading={test.isPending} onClick={() => test.mutate()}>Test</Button>
          )}
        </div>
      </div>
    </Card>
  );
}

export default function DataSourcesPage() {
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useDataSources();
  const [filter, setFilter] = useState<'all' | DataSourceType>('all');
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DataSource>();
  const [deleting, setDeleting] = useState<DataSource>();
  const [preview, setPreview] = useState<DataSource | null>(null);

  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/data-sources/${id}`),
    onSuccess: () => {
      toast.success('Data source deleted');
      qc.invalidateQueries({ queryKey: queryKeys.dataSources });
      qc.invalidateQueries({ queryKey: queryKeys.rules });
      setDeleting(undefined);
    },
    onError: (err) => { toast.error(errorMessage(err)); setDeleting(undefined); },
  });

  const filtered = useMemo(
    () => (data ?? []).filter((s) => (filter === 'all' || s.type === filter) && s.name.toLowerCase().includes(search.toLowerCase())),
    [data, filter, search],
  );
  const counts = (t: DataSourceType) => data?.filter((s) => s.type === t).length ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Connections"
        title="Data Sources"
        description="Databases and files that feed validation rules and reconciliation jobs."
        actions={canWrite && <Button icon={<Plus className="size-4" />} onClick={() => { setEditing(undefined); setFormOpen(true); }}>New data source</Button>}
      />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'all', label: 'All', count: data?.length },
            ...(Object.keys(SOURCE_META) as DataSourceType[]).map((t) => ({ value: t, label: SOURCE_META[t].label, count: counts(t) })),
          ]}
        />
        <div className="w-full lg:w-72"><Input icon={<Search />} placeholder="Search sources…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      </div>

      {error ? <Card><ErrorState error={error} onRetry={() => refetch()} /></Card> : isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-72 rounded-[var(--radius-card)]" />)}</div>
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Database />} title="No data sources found" description="Try a different filter, or connect a new source to get started." action={canWrite && <Button icon={<Plus className="size-4" />} onClick={() => setFormOpen(true)}>New data source</Button>} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {filtered.map((s, i) => (
            <div key={s.id} className="animate-fade-in" style={{ animationDelay: `${i * 40}ms` }}>
              <SourceCard s={s} canWrite={canWrite} onEdit={() => { setEditing(s); setFormOpen(true); }} onDelete={() => setDeleting(s)} onPreview={() => setPreview(s)} />
            </div>
          ))}
        </div>
      )}

      <DataSourceForm open={formOpen} onClose={() => setFormOpen(false)} source={editing} />
      <PreviewDrawer source={preview} onClose={() => setPreview(null)} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(undefined)}
        onConfirm={() => deleting && del.mutate(deleting.id)}
        loading={del.isPending}
        title="Delete data source?"
        message={<>This permanently removes <b className="text-fg">{deleting?.name}</b> and all validation rules attached to it. Sources referenced by reconciliation jobs cannot be deleted.</>}
      />
    </>
  );
}
