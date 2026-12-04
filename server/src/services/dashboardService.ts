import type { DashboardData, EntityName, Severity, SuccessRatePoint, TrendPoint } from '@drvf/shared';
import { db } from '../data/store.js';
import { recentAudit } from './auditService.js';

const DAY = 86_400_000;
const dayKey = (iso: string) => iso.slice(0, 10);
const pctDelta = (cur: number, prev: number) => (prev === 0 ? 0 : Math.round(((cur - prev) / prev) * 1000) / 10);

function windowStats(fromMs: number, toMs: number) {
  const inWin = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= fromMs && t < toMs;
  };
  const exes = db.executions.filter((e) => inWin(e.executedAt));
  const runs = db.runs.filter((r) => inWin(r.startedAt));
  const scanned = exes.reduce((s, e) => s + e.recordsScanned, 0);
  const failed = exes.reduce((s, e) => s + e.failedRecords, 0);
  const reconRecords = runs.reduce((s, r) => s + r.summary.totalA + r.summary.totalB, 0);
  const reconIssues = runs.reduce((s, r) => s + r.summary.missing + r.summary.extra + r.summary.mismatched + r.summary.duplicates, 0);
  const avgMatch = runs.length ? runs.reduce((s, r) => s + r.summary.matchRate, 0) / runs.length : 100;
  const validationPass = scanned ? (1 - failed / scanned) * 100 : 100;
  return {
    records: scanned + reconRecords,
    failed,
    reconIssues,
    quality: Math.round((validationPass * 0.5 + avgMatch * 0.5) * 10) / 10,
  };
}

export function buildDashboard(): DashboardData {
  const now = Date.now();
  const cur = windowStats(now - 7 * DAY, now + DAY);
  const prev = windowStats(now - 14 * DAY, now - 7 * DAY);

  const days = Array.from({ length: 30 }, (_, i) => dayKey(new Date(now - (29 - i) * DAY).toISOString()));
  const errorTrend: TrendPoint[] = days.map((date) => {
    const p: TrendPoint = { date, critical: 0, high: 0, medium: 0, low: 0, total: 0 };
    for (const e of db.executions) {
      if (dayKey(e.executedAt) !== date) continue;
      p[e.severity] += e.failedRecords;
      p.total += e.failedRecords;
    }
    return p;
  });

  const successRate: SuccessRatePoint[] = days.map((date) => {
    const runs = db.runs.filter((r) => dayKey(r.startedAt) === date);
    const matched = runs.reduce((s, r) => s + r.summary.matched, 0);
    const unmatched = runs.reduce((s, r) => s + r.summary.missing + r.summary.mismatched + r.summary.extra, 0);
    return { date, matched, unmatched, successRate: matched + unmatched ? Math.round((matched / (matched + unmatched)) * 1000) / 10 : 0 };
  });

  const open = db.issues.filter((i) => i.status === 'open' || i.status === 'in_progress');
  const severities: Severity[] = ['critical', 'high', 'medium', 'low'];
  const entityCounts = new Map<EntityName, number>();
  open.forEach((i) => entityCounts.set(i.entity, (entityCounts.get(i.entity) ?? 0) + 1));

  const sourceHealth = db.dataSources.map((s) => {
    const latest = new Map<string, { scanned: number; failed: number }>();
    for (const e of db.executions) if (e.dataSourceId === s.id) latest.set(e.ruleId, { scanned: e.recordsScanned, failed: e.failedRecords });
    const scanned = [...latest.values()].reduce((a, b) => a + b.scanned, 0);
    const failed = [...latest.values()].reduce((a, b) => a + b.failed, 0);
    const quality = s.status === 'error' ? 0 : scanned ? Math.round((1 - failed / scanned) * 1000) / 10 : 100;
    return { id: s.id, name: s.name, type: s.type, status: s.status, quality };
  });

  return {
    kpis: {
      totalRecords: cur.records,
      totalRecordsDelta: pctDelta(cur.records, prev.records),
      validationErrors: cur.failed,
      validationErrorsDelta: pctDelta(cur.failed, prev.failed),
      reconciliationIssues: cur.reconIssues,
      reconciliationIssuesDelta: pctDelta(cur.reconIssues, prev.reconIssues),
      dataQualityScore: cur.quality,
      dataQualityScoreDelta: Math.round((cur.quality - prev.quality) * 10) / 10,
    },
    errorTrend,
    successRate,
    severityDistribution: severities.map((severity) => ({ severity, count: open.filter((i) => i.severity === severity).length })),
    issuesByEntity: [...entityCounts].map(([entity, count]) => ({ entity, count })).sort((a, b) => b.count - a.count),
    sourceHealth,
    recentActivity: recentAudit(12),
  };
}
