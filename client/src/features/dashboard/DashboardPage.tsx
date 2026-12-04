import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Activity, AlertTriangle, ArrowRight, Database, GitCompareArrows, Layers, RefreshCw, ShieldAlert, ShieldCheck, Sparkles,
} from 'lucide-react';
import type { AuditEntry, DashboardData } from '@drvf/shared';
import { api } from '@/lib/api';
import { ENTITY_META, SEVERITY_META, SOURCE_META } from '@/lib/constants';
import { cn, fmtCompact, fmtNumber, fmtRelative, fmtShortDate } from '@/lib/utils';
import { queryKeys } from '@/hooks/queries';
import { useAuth } from '@/features/auth/AuthContext';
import { axisProps, ChartTooltip } from '@/components/charts/ChartTooltip';
import {
  Badge, Button, Card, CardBody, CardHeader, ErrorState, KpiCard, PageHeader, ProgressBar, ScoreRing, Skeleton, Tabs,
} from '@/components/ui';

const ACTIVITY_ICON: Record<AuditEntry['entityType'], typeof Activity> = {
  issue: AlertTriangle, rule: ShieldCheck, data_source: Database, job: GitCompareArrows, settings: Layers, auth: Sparkles,
};

const ACTIVITY_TONE: Record<AuditEntry['entityType'], string> = {
  issue: 'bg-danger-soft text-danger', rule: 'bg-primary-soft text-primary', data_source: 'bg-info-soft text-info',
  job: 'bg-success-soft text-success', settings: 'bg-warning-soft text-warning', auth: 'bg-surface-2 text-fg-muted',
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [range, setRange] = useState<'14' | '30'>('30');
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: queryKeys.dashboard,
    queryFn: () => api.get<DashboardData>('/dashboard'),
  });

  if (error) return <Card><ErrorState error={error} onRetry={() => refetch()} /></Card>;

  const trend = data?.errorTrend.slice(-Number(range)) ?? [];
  const success = data?.successRate.slice(-Number(range)) ?? [];
  const k = data?.kpis;
  const openTotal = data?.severityDistribution.reduce((s, x) => s + x.count, 0) ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={<>{greeting()}, <span className="text-gradient">{user?.name.split(' ')[0]}</span></>}
        description="Data quality health across your real estate portfolio systems — last 7 days compared with the previous week."
        actions={
          <>
            <Tabs size="sm" value={range} onChange={setRange} items={[{ value: '14', label: '14 days' }, { value: '30', label: '30 days' }]} />
            <Button variant="secondary" icon={<RefreshCw className={cn('size-4', isFetching && 'animate-spin')} />} onClick={() => refetch()}>
              Refresh
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard loading={isLoading} label="Total Records Processed" value={k ? fmtNumber(k.totalRecords) : ''} icon={<Database />} accent="indigo" delta={k?.totalRecordsDelta} footnote="vs. last week" />
        <KpiCard loading={isLoading} label="Validation Errors" value={k ? fmtNumber(k.validationErrors) : ''} icon={<ShieldAlert />} accent="rose" delta={k?.validationErrorsDelta} invertDelta footnote="failed records" />
        <KpiCard loading={isLoading} label="Reconciliation Issues" value={k ? fmtNumber(k.reconciliationIssues) : ''} icon={<GitCompareArrows />} accent="amber" delta={k?.reconciliationIssuesDelta} invertDelta footnote="discrepancies" />
        <KpiCard loading={isLoading} label="Data Quality Score" value={k ? `${k.dataQualityScore.toFixed(1)}%` : ''} icon={<Sparkles />} accent="emerald" delta={k?.dataQualityScoreDelta} deltaSuffix=" pts" footnote="target 95%" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Error Trend" description="Failed validation records per day by severity" icon={<Activity className="size-4.5" />} />
          <CardBody className="h-80 pt-4">
            {isLoading ? <Skeleton className="h-full" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ left: -16, right: 8, top: 8 }}>
                  <defs>
                    {(['critical', 'high', 'medium', 'low'] as const).map((s) => (
                      <linearGradient key={s} id={`g-${s}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={SEVERITY_META[s].color} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={SEVERITY_META[s].color} stopOpacity={0.02} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="date" tickFormatter={fmtShortDate} {...axisProps} minTickGap={24} />
                  <YAxis {...axisProps} />
                  <Tooltip content={<ChartTooltip labelFormatter={fmtShortDate} />} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  {(['critical', 'high', 'medium', 'low'] as const).map((s) => (
                    <Area key={s} type="monotone" dataKey={s} name={SEVERITY_META[s].label} stackId="1" stroke={SEVERITY_META[s].color} strokeWidth={2} fill={`url(#g-${s})`} />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>

        <Card glass>
          <CardHeader title="Data Quality Score" description="Blended validation pass-rate & match rate" icon={<Sparkles className="size-4.5" />} />
          <CardBody className="flex flex-col items-center">
            {isLoading || !k ? <Skeleton className="size-40 rounded-full" /> : <ScoreRing value={k.dataQualityScore} size={168} stroke={14} label="This week" />}
            <div className="mt-6 w-full space-y-3">
              {data?.sourceHealth.filter((s) => s.status !== 'error').slice(0, 4).map((s) => (
                <div key={s.id}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="truncate text-fg-muted">{s.name.split(' — ')[0]}</span>
                    <span className="font-semibold tabular-nums">{s.quality.toFixed(1)}%</span>
                  </div>
                  <ProgressBar value={s.quality} tone={s.quality >= 99 ? 'success' : s.quality >= 97 ? 'warning' : 'danger'} />
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Reconciliation Success Rate" description="Matched vs. unmatched records and daily success rate" icon={<GitCompareArrows className="size-4.5" />} />
          <CardBody className="h-80 pt-4">
            {isLoading ? <Skeleton className="h-full" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={success} margin={{ left: -8, right: -8, top: 8 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="date" tickFormatter={fmtShortDate} {...axisProps} minTickGap={24} />
                  <YAxis yAxisId="l" {...axisProps} tickFormatter={(v) => fmtCompact(v)} />
                  <YAxis yAxisId="r" orientation="right" domain={[80, 100]} {...axisProps} tickFormatter={(v) => `${v}%`} />
                  <Tooltip content={<ChartTooltip labelFormatter={fmtShortDate} />} cursor={{ fill: 'var(--surface-2)' }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar yAxisId="l" dataKey="matched" name="Matched" stackId="a" fill="var(--primary)" fillOpacity={0.85} radius={[0, 0, 0, 0]} maxBarSize={18} />
                  <Bar yAxisId="l" dataKey="unmatched" name="Unmatched" stackId="a" fill="#f97316" radius={[4, 4, 0, 0]} maxBarSize={18} />
                  <Line yAxisId="r" type="monotone" dataKey="successRate" name="Success rate %" stroke="var(--success)" strokeWidth={2.5} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Open Exceptions"
            description={`${openTotal} active issues by severity`}
            icon={<AlertTriangle className="size-4.5" />}
            action={<Link to="/exceptions" className="text-xs font-medium text-primary hover:underline">View all</Link>}
          />
          <CardBody>
            {isLoading ? <Skeleton className="mx-auto size-44 rounded-full" /> : (
              <div className="relative h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data?.severityDistribution} dataKey="count" nameKey="severity" innerRadius={60} outerRadius={88} paddingAngle={3} cornerRadius={6} stroke="none">
                      {data?.severityDistribution.map((s) => <Cell key={s.severity} fill={SEVERITY_META[s.severity].color} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                  <div><div className="text-3xl font-bold">{openTotal}</div><div className="text-xs text-fg-subtle">active</div></div>
                </div>
              </div>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              {data?.severityDistribution.map((s) => (
                <Link key={s.severity} to={`/exceptions?severity=${s.severity}`} className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-xs hover:bg-surface-2">
                  <span className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: SEVERITY_META[s.severity].color }} />{SEVERITY_META[s.severity].label}</span>
                  <span className="font-semibold tabular-nums">{s.count}</span>
                </Link>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader title="Issues by Entity" description="Active exceptions per real estate domain" icon={<Layers className="size-4.5" />} />
          <CardBody className="h-72">
            {isLoading ? <Skeleton className="h-full" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.issuesByEntity.map((e) => ({ ...e, label: ENTITY_META[e.entity].label }))} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid stroke="var(--chart-grid)" horizontal={false} strokeDasharray="3 3" />
                  <XAxis type="number" {...axisProps} allowDecimals={false} />
                  <YAxis type="category" dataKey="label" {...axisProps} width={110} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--surface-2)' }} />
                  <Bar dataKey="count" name="Issues" fill="var(--primary)" radius={[0, 6, 6, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Source Health"
            description="Connection status & rule pass rate"
            icon={<Database className="size-4.5" />}
            action={<Link to="/data-sources" className="text-xs font-medium text-primary hover:underline">Manage</Link>}
          />
          <CardBody className="space-y-2.5">
            {isLoading && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
            {data?.sourceHealth.map((s) => {
              const meta = SOURCE_META[s.type];
              return (
                <div key={s.id} className="flex items-center gap-3 rounded-xl border border-border p-2.5">
                  <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white', meta.gradient)}><meta.icon className="size-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{s.name}</div>
                    <div className="text-[11px] text-fg-subtle">{meta.label}</div>
                  </div>
                  {s.status === 'error'
                    ? <Badge tone="danger" dot>Offline</Badge>
                    : <Badge tone={s.quality >= 99 ? 'success' : 'warning'}>{s.quality.toFixed(1)}%</Badge>}
                </div>
              );
            })}
          </CardBody>
        </Card>

        <Card className="lg:col-span-2 xl:col-span-1">
          <CardHeader title="Recent Activity" description="Latest actions across the workspace" icon={<Activity className="size-4.5" />} />
          <CardBody className="pt-4">
            {isLoading && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="mb-3 h-10" />)}
            <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-border">
              {data?.recentActivity.slice(0, 8).map((a) => {
                const Icon = ACTIVITY_ICON[a.entityType];
                return (
                  <li key={a.id} className="relative flex gap-3">
                    <span className={cn('relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-surface', ACTIVITY_TONE[a.entityType])}><Icon className="size-3.5" /></span>
                    <div className="min-w-0 pt-0.5">
                      <p className="line-clamp-2 text-[13px] leading-snug"><span className="font-semibold">{a.actorName}</span> <span className="text-fg-muted">{a.details}</span></p>
                      <span className="text-[11px] text-fg-subtle">{fmtRelative(a.timestamp)}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
            <Link to="/reports" className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              Open reports <ArrowRight className="size-3.5" />
            </Link>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
