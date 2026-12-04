import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowLeft, ArrowLeftRight, CheckCircle2, Copy, Download, FileMinus, FilePlus, GitCompareArrows, Play, Search, Sigma } from 'lucide-react';
import type { DiscrepancyType, ReconciliationJob, ReconciliationRun, ReconciliationSummary } from '@drvf/shared';
import { api } from '@/lib/api';
import { DISCREPANCY_META, ENTITY_META } from '@/lib/constants';
import { exportExcel } from '@/lib/export';
import { cn, fmtDateTime, fmtNumber, fmtShortDate, fmtValue } from '@/lib/utils';
import { queryKeys, useDataSources } from '@/hooks/queries';
import { useAuth } from '@/features/auth/AuthContext';
import { axisProps, ChartTooltip } from '@/components/charts/ChartTooltip';
import {
  Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Input, PageHeader, Pagination, ScoreRing, Skeleton, Spinner, Table, Tabs, Td, Th, THead, TRow,
} from '@/components/ui';
import { SourcePill, useRunJob } from './JobsPage';

type RunListItem = Omit<ReconciliationRun, 'discrepancies'> & { discrepancyCount: number };
const PAGE_SIZE = 12;

export default function JobDetailPage() {
  const { jobId = '' } = useParams();
  const { canWrite } = useAuth();
  const { data: sources } = useDataSources();
  const runJob = useRunJob();
  const [type, setType] = useState<'all' | DiscrepancyType>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const job = useQuery({ queryKey: queryKeys.job(jobId), queryFn: () => api.get<ReconciliationJob>(`/reconciliation/jobs/${jobId}`) });
  const run = useQuery({ queryKey: queryKeys.latestRun(jobId), queryFn: () => api.get<ReconciliationRun>(`/reconciliation/jobs/${jobId}/latest-run`), retry: false });
  const runs = useQuery({ queryKey: queryKeys.jobRuns(jobId), queryFn: () => api.get<RunListItem[]>(`/reconciliation/jobs/${jobId}/runs`) });

  const discrepancies = useMemo(() => {
    const q = search.toLowerCase();
    return (run.data?.discrepancies ?? []).filter((d) => (type === 'all' || d.type === type) && (!q || `${d.key} ${d.field ?? ''} ${d.description}`.toLowerCase().includes(q)));
  }, [run.data, type, search]);

  if (job.error) return <Card><ErrorState error={job.error} onRetry={() => job.refetch()} /></Card>;
  if (job.isLoading || !job.data) return <Spinner className="py-32" label="Loading job…" />;

  const j = job.data;
  const s: ReconciliationSummary | undefined = run.data?.summary;
  const srcA = sources?.find((x) => x.id === j.sourceAId);
  const srcB = sources?.find((x) => x.id === j.sourceBId);
  const pageRows = discrepancies.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const counts = (t: DiscrepancyType) => run.data?.discrepancies.filter((d) => d.type === t).length ?? 0;
  const history = [...(runs.data ?? [])].reverse().slice(-30);

  const doRun = () => runJob.mutate(j, {
    onSuccess: () => { run.refetch(); runs.refetch(); setPage(1); },
  });

  const exportDiffs = () =>
    exportExcel({
      title: `Difference summary — ${j.name}`,
      subtitle: `Run ${run.data ? fmtDateTime(run.data.startedAt) : ''}`,
      fileName: `drvf-differences-${j.id}`,
      summary: s && [
        { label: 'Source A records', value: s.totalA }, { label: 'Source B records', value: s.totalB }, { label: 'Matched', value: s.matched },
        { label: 'Missing', value: s.missing }, { label: 'Extra', value: s.extra }, { label: 'Mismatched records', value: s.mismatched },
        { label: 'Duplicates', value: s.duplicates }, { label: 'Match rate %', value: s.matchRate },
      ],
      columns: [
        { header: 'Type', value: (d) => DISCREPANCY_META[d.type].label, width: 16 },
        { header: 'Key', value: (d) => d.key, width: 18 },
        { header: 'Field', value: (d) => d.field ?? '', width: 20 },
        { header: 'Source A value', value: (d) => (d.valueA === undefined ? '' : fmtValue(d.valueA)), width: 22 },
        { header: 'Source B value', value: (d) => (d.valueB === undefined ? '' : fmtValue(d.valueB)), width: 22 },
        { header: 'Description', value: (d) => d.description, width: 60 },
      ],
      rows: discrepancies,
    });

  const pie = s ? [
    { name: 'Matched', value: s.matched, color: 'var(--success)' },
    { name: 'Missing', value: s.missing, color: DISCREPANCY_META.missing.color },
    { name: 'Extra', value: s.extra, color: DISCREPANCY_META.extra.color },
    { name: 'Mismatched', value: s.mismatched, color: DISCREPANCY_META.mismatch.color },
    { name: 'Duplicates', value: s.duplicates, color: DISCREPANCY_META.duplicate.color },
  ].filter((x) => x.value > 0) : [];

  return (
    <>
      <Link to="/reconciliation" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-fg-muted hover:text-fg"><ArrowLeft className="size-4" /> All jobs</Link>
      <PageHeader
        eyebrow={<>Difference summary · {ENTITY_META[j.entity].label}</>}
        title={j.name}
        description={j.description}
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} disabled={!discrepancies.length} onClick={exportDiffs}>Export Excel</Button>
            {canWrite && <Button icon={<Play className="size-4" />} loading={runJob.isPending} onClick={doRun}>Run now</Button>}
          </>
        }
      />

      <Card glass className="mb-4 flex flex-col gap-4 p-4 md:flex-row md:items-center">
        <div className="flex flex-1 items-center gap-3">
          <SourcePill label="Source A (reference)" source={srcA} />
          <ArrowLeftRight className="size-5 shrink-0 text-primary" />
          <SourcePill label="Source B (target)" source={srcB} align="right" />
        </div>
        <div className="flex flex-wrap gap-2 border-t border-border pt-3 text-xs text-fg-muted md:border-t-0 md:border-l md:pt-0 md:pl-4">
          <span>Key: {j.keyFields.map((k) => <code key={k} className="ml-1 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-fg">{k}</code>)}</span>
          <span>· {j.mappings.filter((m) => m.compare).length} compared fields</span>
          <span>· Last run {run.data ? fmtDateTime(run.data.startedAt) : '—'}</span>
        </div>
      </Card>

      {run.isLoading ? <Skeleton className="h-72 rounded-[var(--radius-card)]" /> : !s ? (
        <Card><EmptyState icon={<GitCompareArrows />} title="This job has not been run yet" description="Run the job to compare both sources and generate a difference summary." action={canWrite && <Button icon={<Play className="size-4" />} loading={runJob.isPending} onClick={doRun}>Run now</Button>} /></Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            {[
              { label: 'Source A', value: s.totalA, icon: Sigma, tone: 'text-fg' },
              { label: 'Source B', value: s.totalB, icon: Sigma, tone: 'text-fg' },
              { label: 'Matched', value: s.matched, icon: CheckCircle2, tone: 'text-success' },
              { label: 'Missing', value: s.missing, icon: FileMinus, tone: 'text-danger' },
              { label: 'Extra', value: s.extra, icon: FilePlus, tone: 'text-info' },
              { label: 'Mismatched', value: s.mismatched, icon: ArrowLeftRight, tone: 'text-warning' },
              { label: 'Duplicates', value: s.duplicates, icon: Copy, tone: 'text-orange-500' },
            ].map((k) => (
              <Card key={k.label} className="p-4">
                <div className="flex items-center gap-1.5 text-xs text-fg-muted"><k.icon className={cn('size-3.5', k.tone)} />{k.label}</div>
                <div className={cn('mt-1 text-2xl font-bold tabular-nums', k.value && k.tone)}>{fmtNumber(k.value)}</div>
              </Card>
            ))}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader title="Match rate" description="Unique Source A keys fully matched" />
              <CardBody className="flex items-center justify-around gap-4">
                <ScoreRing value={s.matchRate} size={140} stroke={12} />
                <div className="h-36 w-36">
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={pie} dataKey="value" nameKey="name" innerRadius={38} outerRadius={64} paddingAngle={2} stroke="none">
                        {pie.map((p) => <Cell key={p.name} fill={p.color} />)}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Mismatches by field" description="Value differences on compared fields" />
              <CardBody className="h-52 pt-3">
                <ResponsiveContainer>
                  <BarChart data={s.fieldBreakdown} layout="vertical" margin={{ left: 8, right: 12 }}>
                    <CartesianGrid stroke="var(--chart-grid)" horizontal={false} strokeDasharray="3 3" />
                    <XAxis type="number" {...axisProps} allowDecimals={false} />
                    <YAxis type="category" dataKey="field" {...axisProps} width={120} tick={{ fontFamily: 'var(--font-mono)', fontSize: 10, fill: 'var(--fg-muted)' }} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--surface-2)' }} />
                    <Bar dataKey="mismatches" name="Mismatches" fill="#eab308" radius={[0, 6, 6, 0]} maxBarSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Match rate trend" description={`Last ${history.length} runs`} />
              <CardBody className="h-52 pt-3">
                <ResponsiveContainer>
                  <LineChart data={history.map((r) => ({ date: r.startedAt, rate: r.summary.matchRate }))} margin={{ left: -20, right: 8 }}>
                    <CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={fmtShortDate} {...axisProps} minTickGap={24} />
                    <YAxis domain={['auto', 100]} {...axisProps} />
                    <Tooltip content={<ChartTooltip labelFormatter={fmtDateTime} valueSuffix="%" />} />
                    <Line type="monotone" dataKey="rate" name="Match rate" stroke="var(--primary)" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
          </div>

          <Card className="mt-4 overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-border p-4 xl:flex-row xl:items-center xl:justify-between">
              <Tabs
                value={type}
                onChange={(v) => { setType(v); setPage(1); }}
                items={[
                  { value: 'all', label: 'All differences', count: run.data?.discrepancies.length },
                  ...(['missing', 'extra', 'mismatch', 'duplicate'] as const).map((t) => ({ value: t, label: DISCREPANCY_META[t].label, count: counts(t) })),
                ]}
              />
              <div className="xl:w-72"><Input icon={<Search />} placeholder="Search key or field…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
            </div>
            {!discrepancies.length ? (
              <EmptyState icon={<CheckCircle2 />} title="No differences" description="Nothing matches the current filter — the sources agree." />
            ) : (
              <>
                <Table>
                  <THead><tr><Th>Type</Th><Th>Record key</Th><Th>Field</Th><Th>Source A</Th><Th>Source B</Th><Th>Details</Th></tr></THead>
                  <tbody>
                    {pageRows.map((d) => (
                      <TRow key={d.id}>
                        <Td><Badge tone={DISCREPANCY_META[d.type].tone} dot>{DISCREPANCY_META[d.type].label}</Badge></Td>
                        <Td className="font-mono text-xs font-semibold">{d.key}</Td>
                        <Td className="font-mono text-xs">{d.field ?? (d.side ? `Source ${d.side}` : '—')}</Td>
                        <Td>{d.type === 'mismatch' ? <span className="inline-block rounded-md bg-success-soft px-2 py-0.5 font-mono text-xs text-success">{fmtValue(d.valueA)}</span> : <span className="text-fg-subtle">—</span>}</Td>
                        <Td>{d.type === 'mismatch' ? <span className="inline-block rounded-md bg-danger-soft px-2 py-0.5 font-mono text-xs text-danger">{fmtValue(d.valueB)}</span> : <span className="text-fg-subtle">—</span>}</Td>
                        <Td className="text-xs text-fg-muted">{d.description}</Td>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
                <Pagination page={page} pageSize={PAGE_SIZE} total={discrepancies.length} onChange={setPage} />
              </>
            )}
          </Card>
        </>
      )}
    </>
  );
}
