import type { DateRange, ReconciliationReport, RuleType, ValidationReport } from '@drvf/shared';
import { db } from '../data/store.js';
import { inRange } from '../utils/helpers.js';

const round1 = (n: number) => Math.round(n * 10) / 10;

export function validationReport(range: DateRange): ValidationReport {
  const rows = db.executions
    .filter((e) => inRange(e.executedAt, range.from, range.to))
    .sort((a, b) => b.executedAt.localeCompare(a.executedAt))
    .map(({ samples, ...rest }) => ({ ...rest, samples: samples.slice(0, 5) }));
  const passed = rows.filter((r) => r.status === 'passed').length;
  const recordsScanned = rows.reduce((s, r) => s + r.recordsScanned, 0);
  const failedRecords = rows.reduce((s, r) => s + r.failedRecords, 0);
  const byType = new Map<RuleType, { executions: number; failedRecords: number }>();
  for (const r of rows) {
    const t = byType.get(r.ruleType) ?? { executions: 0, failedRecords: 0 };
    t.executions++;
    t.failedRecords += r.failedRecords;
    byType.set(r.ruleType, t);
  }
  return {
    generatedAt: new Date().toISOString(),
    range,
    totals: {
      executions: rows.length,
      passed,
      failed: rows.filter((r) => r.status !== 'passed').length,
      recordsScanned,
      failedRecords,
      // Share of scanned records that passed validation
      passRate: recordsScanned ? round1((1 - failedRecords / recordsScanned) * 100) : 0,
    },
    byRuleType: [...byType].map(([type, v]) => ({ type, ...v })),
    rows,
  };
}

export function reconciliationReport(range: DateRange): ReconciliationReport {
  const rows = db.runs
    .filter((r) => inRange(r.startedAt, range.from, range.to))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map((r) => ({ ...r, discrepancies: [], jobName: db.jobs.find((j) => j.id === r.jobId)?.name ?? 'Deleted job' }));
  const sum = (k: 'matched' | 'missing' | 'extra' | 'mismatched' | 'duplicates') => rows.reduce((s, r) => s + r.summary[k], 0);
  return {
    generatedAt: new Date().toISOString(),
    range,
    totals: {
      runs: rows.length,
      matched: sum('matched'),
      missing: sum('missing'),
      extra: sum('extra'),
      mismatched: sum('mismatched'),
      duplicates: sum('duplicates'),
      avgMatchRate: rows.length ? round1(rows.reduce((s, r) => s + r.summary.matchRate, 0) / rows.length) : 0,
    },
    rows,
  };
}
