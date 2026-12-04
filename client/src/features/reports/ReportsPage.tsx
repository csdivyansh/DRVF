import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarRange, FileDown, FileSpreadsheet, GitCompareArrows, ShieldCheck } from 'lucide-react';
import type { ReconciliationReport, ValidationReport } from '@drvf/shared';
import { api, errorMessage } from '@/lib/api';
import { RULE_META } from '@/lib/constants';
import { exportExcel, exportPdf, type ExportSpec } from '@/lib/export';
import { cn, fmtDate, fmtDateTime, fmtNumber, fmtShortDate, toIsoDate } from '@/lib/utils';
import { queryKeys } from '@/hooks/queries';
import { axisProps, ChartTooltip } from '@/components/charts/ChartTooltip';
import {
  Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Skeleton, Table, TableSkeleton, Tabs, Td, Th, THead, TRow,
} from '@/components/ui';

type Kind = 'validation' | 'reconciliation';
type ReconRow = ReconciliationReport['rows'][number];
type ValRow = ValidationReport['rows'][number];

const PRESETS = [
  { label: '7D', days: 7 },
  { label: '30D', days: 30 },
  { label: '60D', days: 60 },
];
const PAGE_SIZE = 15;

const daysBack = (n: number) => toIsoDate(new Date(Date.now() - n * 86_400_000));

export default function ReportsPage() {
  const [kind, setKind] = useState<Kind>('validation');
  const [from, setFrom] = useState(daysBack(30));
  const [to, setTo] = useState(toIsoDate(new Date()));
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);
  const invalidRange = from > to;

  const report = useQuery({
    queryKey: queryKeys.report(kind, from, to),
    queryFn: () => api.get<ValidationReport | ReconciliationReport>(`/reports/${kind}`, { from, to }),
    enabled: !invalidRange,
  });

  const val = kind === 'validation' ? (report.data as ValidationReport | undefined) : undefined;
  const rec = kind === 'reconciliation' ? (report.data as ReconciliationReport | undefined) : undefined;

  const dailyValidation = useMemo(() => {
    const m = new Map<string, { date: string; scanned: number; failed: number }>();
    val?.rows.forEach((r) => {
      const d = r.executedAt.slice(0, 10);
      const e = m.get(d) ?? { date: d, scanned: 0, failed: 0 };
      e.scanned += r.recordsScanned;
      e.failed += r.failedRecords;
      m.set(d, e);
    });
    return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [val]);

  const dailyRecon = useMemo(() => {
    const m = new Map<string, { date: string; rate: number; n: number; discrepancies: number }>();
    rec?.rows.forEach((r) => {
      const d = r.startedAt.slice(0, 10);
      const e = m.get(d) ?? { date: d, rate: 0, n: 0, discrepancies: 0 };
      e.rate += r.summary.matchRate;
      e.n++;
      e.discrepancies += r.summary.missing + r.summary.extra + r.summary.mismatched + r.summary.duplicates;
      m.set(d, e);
    });
    return [...m.values()].map((e) => ({ ...e, rate: Math.round((e.rate / e.n) * 10) / 10 })).sort((a, b) => a.date.localeCompare(b.date));
  }, [rec]);

  const subtitle = `Period ${fmtDate(from)} – ${fmtDate(to)}`;

  const validationSpec = (val: ValidationReport): ExportSpec<ValRow> => ({
        title: 'Validation Report', subtitle, fileName: `drvf-validation-report-${from}_${to}`,
        summary: [
          { label: 'Executions', value: fmtNumber(val.totals.executions) }, { label: 'Record pass rate', value: `${val.totals.passRate}%` },
          { label: 'Records scanned', value: fmtNumber(val.totals.recordsScanned) }, { label: 'Failed records', value: fmtNumber(val.totals.failedRecords) },
        ],
        columns: [
          { header: 'Executed at', value: (r) => fmtDateTime(r.executedAt), width: 20 },
          { header: 'Rule', value: (r) => r.ruleName, width: 36 },
          { header: 'Type', value: (r) => RULE_META[r.ruleType].label, width: 18 },
          { header: 'Entity', value: (r) => r.entity, width: 12 },
          { header: 'Severity', value: (r) => r.severity, width: 10 },
          { header: 'Status', value: (r) => r.status, width: 10 },
          { header: 'Scanned', value: (r) => r.recordsScanned, width: 10 },
          { header: 'Failed', value: (r) => r.failedRecords, width: 10 },
          { header: 'Duration (ms)', value: (r) => r.durationMs, width: 14 },
        ],
        rows: val.rows,
  });

  const reconSpec = (rec: ReconciliationReport): ExportSpec<ReconRow> => ({
        title: 'Reconciliation Report', subtitle, fileName: `drvf-reconciliation-report-${from}_${to}`,
        summary: [
          { label: 'Runs', value: fmtNumber(rec.totals.runs) }, { label: 'Avg match rate', value: `${rec.totals.avgMatchRate}%` },
          { label: 'Missing', value: fmtNumber(rec.totals.missing) }, { label: 'Mismatched', value: fmtNumber(rec.totals.mismatched) },
          { label: 'Duplicates', value: fmtNumber(rec.totals.duplicates) },
        ],
        columns: [
          { header: 'Run at', value: (r) => fmtDateTime(r.startedAt), width: 20 },
          { header: 'Job', value: (r) => r.jobName, width: 38 },
          { header: 'Source A', value: (r) => r.summary.totalA, width: 10 },
          { header: 'Source B', value: (r) => r.summary.totalB, width: 10 },
          { header: 'Matched', value: (r) => r.summary.matched, width: 10 },
          { header: 'Missing', value: (r) => r.summary.missing, width: 10 },
          { header: 'Extra', value: (r) => r.summary.extra, width: 10 },
          { header: 'Mismatched', value: (r) => r.summary.mismatched, width: 12 },
          { header: 'Duplicates', value: (r) => r.summary.duplicates, width: 12 },
          { header: 'Match rate %', value: (r) => r.summary.matchRate, width: 13 },
        ],
        rows: rec.rows,
  });

  const doExport = async (format: 'pdf' | 'xlsx') => {
    if (!report.data?.rows.length) return toast.error('Nothing to export for this period');
    const run = <T,>(spec: ExportSpec<T>) => (format === 'pdf' ? exportPdf(spec) : exportExcel(spec));
    setExporting(format);
    try {
      if (val) await run(validationSpec(val));
      else if (rec) await run(reconSpec(rec));
      toast.success(`${kind === 'validation' ? 'Validation' : 'Reconciliation'} report exported as ${format.toUpperCase()}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(null);
    }
  };

  const rowCount = report.data?.rows.length ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Insights"
        title="Reports"
        description="Audit-ready validation and reconciliation reports with PDF and Excel export."
        actions={
          <>
            <Button variant="secondary" icon={<FileDown className="size-4" />} loading={exporting === 'pdf'} disabled={!rowCount} onClick={() => doExport('pdf')}>Export PDF</Button>
            <Button variant="secondary" icon={<FileSpreadsheet className="size-4" />} loading={exporting === 'xlsx'} disabled={!rowCount} onClick={() => doExport('xlsx')}>Export Excel</Button>
          </>
        }
      />

      <Card glass className="mb-4 flex flex-col gap-4 p-4 lg:flex-row lg:items-end lg:justify-between">
        <Tabs
          value={kind}
          onChange={(k) => { setKind(k); setPage(1); }}
          items={[{ value: 'validation', label: 'Validation Report', icon: <ShieldCheck className="size-4" /> }, { value: 'reconciliation', label: 'Reconciliation Report', icon: <GitCompareArrows className="size-4" /> }]}
        />
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex gap-1 rounded-xl border border-border bg-surface-2/70 p-1">
            {PRESETS.map((p) => {
              const active = from === daysBack(p.days) && to === toIsoDate(new Date());
              return (
                <button key={p.label} className={cn('cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium', active ? 'bg-surface text-fg shadow-soft' : 'text-fg-muted hover:text-fg')} onClick={() => { setFrom(daysBack(p.days)); setTo(toIsoDate(new Date())); setPage(1); }}>
                  {p.label}
                </button>
              );
            })}
          </div>
          <Field label="From"><Input type="date" value={from} max={to} invalid={invalidRange} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></Field>
          <Field label="To"><Input type="date" value={to} min={from} invalid={invalidRange} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></Field>
        </div>
      </Card>

      {invalidRange ? (
        <Card><EmptyState icon={<CalendarRange />} title="Invalid date range" description="The start date must be on or before the end date." /></Card>
      ) : report.error ? <Card><ErrorState error={report.error} onRetry={() => report.refetch()} /></Card> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(val
              ? [['Executions', fmtNumber(val.totals.executions)], ['Record pass rate', `${val.totals.passRate}%`], ['Records scanned', fmtNumber(val.totals.recordsScanned)], ['Failed records', fmtNumber(val.totals.failedRecords)]]
              : rec
                ? [['Reconciliation runs', fmtNumber(rec.totals.runs)], ['Avg match rate', `${rec.totals.avgMatchRate}%`], ['Missing + extra', fmtNumber(rec.totals.missing + rec.totals.extra)], ['Value mismatches', fmtNumber(rec.totals.mismatched)]]
                : [['', ''], ['', ''], ['', ''], ['', '']]
            ).map(([label, value], i) => (
              <Card key={i} className="px-5 py-4">
                {report.isLoading ? <><Skeleton className="h-3 w-24" /><Skeleton className="mt-3 h-7 w-20" /></> : (
                  <><div className="text-xs text-fg-muted">{label}</div><div className="mt-1 text-2xl font-bold tabular-nums">{value}</div></>
                )}
              </Card>
            ))}
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title={kind === 'validation' ? 'Daily failed records' : 'Daily average match rate'} description={subtitle} />
              <CardBody className="h-64 pt-3">
                {report.isLoading ? <Skeleton className="h-full" /> : (
                  <ResponsiveContainer>
                    {kind === 'validation' ? (
                      <AreaChart data={dailyValidation} margin={{ left: -16, right: 8 }}>
                        <defs><linearGradient id="rf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--danger)" stopOpacity={0.3} /><stop offset="100%" stopColor="var(--danger)" stopOpacity={0} /></linearGradient></defs>
                        <CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 3" />
                        <XAxis dataKey="date" tickFormatter={fmtShortDate} {...axisProps} minTickGap={24} />
                        <YAxis {...axisProps} />
                        <Tooltip content={<ChartTooltip labelFormatter={fmtShortDate} />} />
                        <Area type="monotone" dataKey="failed" name="Failed records" stroke="var(--danger)" strokeWidth={2} fill="url(#rf)" />
                      </AreaChart>
                    ) : (
                      <AreaChart data={dailyRecon} margin={{ left: -16, right: 8 }}>
                        <defs><linearGradient id="rr" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.3} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient></defs>
                        <CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="3 3" />
                        <XAxis dataKey="date" tickFormatter={fmtShortDate} {...axisProps} minTickGap={24} />
                        <YAxis domain={['auto', 100]} {...axisProps} />
                        <Tooltip content={<ChartTooltip labelFormatter={fmtShortDate} />} />
                        <Area type="monotone" dataKey="rate" name="Match rate %" stroke="var(--primary)" strokeWidth={2} fill="url(#rr)" />
                      </AreaChart>
                    )}
                  </ResponsiveContainer>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={kind === 'validation' ? 'Failures by rule type' : 'Discrepancy mix'} description="Across the selected period" />
              <CardBody className="h-64 pt-3">
                {report.isLoading ? <Skeleton className="h-full" /> : (
                  <ResponsiveContainer>
                    <BarChart
                      data={val ? val.byRuleType.map((b) => ({ name: RULE_META[b.type].label, value: b.failedRecords })) : rec ? [
                        { name: 'Missing', value: rec.totals.missing }, { name: 'Extra', value: rec.totals.extra },
                        { name: 'Mismatched', value: rec.totals.mismatched }, { name: 'Duplicates', value: rec.totals.duplicates },
                      ] : []}
                      layout="vertical"
                      margin={{ left: 8, right: 12 }}
                    >
                      <CartesianGrid stroke="var(--chart-grid)" horizontal={false} strokeDasharray="3 3" />
                      <XAxis type="number" {...axisProps} />
                      <YAxis type="category" dataKey="name" {...axisProps} width={110} />
                      <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--surface-2)' }} />
                      <Bar dataKey="value" name={val ? 'Failed records' : 'Records'} fill="var(--primary)" radius={[0, 6, 6, 0]} maxBarSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardBody>
            </Card>
          </div>

          <Card className="mt-4 overflow-hidden">
            <CardHeader title="Detail" description={`${fmtNumber(rowCount)} ${kind === 'validation' ? 'rule executions' : 'reconciliation runs'}`} className="pb-4" />
            {report.isLoading ? <TableSkeleton rows={8} cols={7} /> : !rowCount ? (
              <EmptyState icon={<CalendarRange />} title="No activity in this period" description="Widen the date range to see results." />
            ) : (
              <>
                <Table>
                  {val ? (
                    <>
                      <THead><tr><Th>Executed</Th><Th>Rule</Th><Th>Type</Th><Th>Status</Th><Th className="text-right">Scanned</Th><Th className="text-right">Failed</Th><Th className="text-right">Duration</Th></tr></THead>
                      <tbody>
                        {val.rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => (
                          <TRow key={r.id}>
                            <Td className="whitespace-nowrap">{fmtDateTime(r.executedAt)}</Td>
                            <Td className="min-w-48 font-medium">{r.ruleName}</Td>
                            <Td className="text-fg-muted">{RULE_META[r.ruleType].label}</Td>
                            <Td><Badge tone={r.status === 'passed' ? 'success' : r.status === 'failed' ? 'danger' : 'warning'}>{r.status}</Badge></Td>
                            <Td className="text-right tabular-nums">{fmtNumber(r.recordsScanned)}</Td>
                            <Td className={cn('text-right font-semibold tabular-nums', r.failedRecords && 'text-danger')}>{fmtNumber(r.failedRecords)}</Td>
                            <Td className="text-right text-fg-muted tabular-nums">{r.durationMs} ms</Td>
                          </TRow>
                        ))}
                      </tbody>
                    </>
                  ) : rec && (
                    <>
                      <THead><tr><Th>Run</Th><Th>Job</Th><Th className="text-right">A / B</Th><Th className="text-right">Matched</Th><Th className="text-right">Missing</Th><Th className="text-right">Extra</Th><Th className="text-right">Mismatch</Th><Th className="text-right">Dupes</Th><Th className="text-right">Match %</Th></tr></THead>
                      <tbody>
                        {rec.rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => (
                          <TRow key={r.id}>
                            <Td className="whitespace-nowrap">{fmtDateTime(r.startedAt)}</Td>
                            <Td className="min-w-56 font-medium">{r.jobName}</Td>
                            <Td className="text-right text-fg-muted tabular-nums">{fmtNumber(r.summary.totalA)} / {fmtNumber(r.summary.totalB)}</Td>
                            <Td className="text-right tabular-nums">{fmtNumber(r.summary.matched)}</Td>
                            <Td className="text-right tabular-nums">{r.summary.missing}</Td>
                            <Td className="text-right tabular-nums">{r.summary.extra}</Td>
                            <Td className="text-right tabular-nums">{r.summary.mismatched}</Td>
                            <Td className="text-right tabular-nums">{r.summary.duplicates}</Td>
                            <Td className={cn('text-right font-semibold tabular-nums', r.summary.matchRate >= 95 ? 'text-success' : r.summary.matchRate >= 85 ? 'text-warning' : 'text-danger')}>{r.summary.matchRate}%</Td>
                          </TRow>
                        ))}
                      </tbody>
                    </>
                  )}
                </Table>
                <Pagination page={page} pageSize={PAGE_SIZE} total={rowCount} onChange={setPage} />
              </>
            )}
          </Card>
        </>
      )}
    </>
  );
}
