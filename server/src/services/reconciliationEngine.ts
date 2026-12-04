import type { Discrepancy, FieldMapping, ReconciliationJob, ReconciliationRun, ReconciliationSummary } from '@drvf/shared';
import type { Row } from '../data/realEstate.js';
import { isBlank, newId, toNumber } from '../utils/helpers.js';

const fmt = (v: unknown) => (isBlank(v) ? '∅' : typeof v === 'number' ? v.toLocaleString('en-US') : String(v));

function valuesEqual(a: unknown, b: unknown, m: FieldMapping): boolean {
  if (isBlank(a) && isBlank(b)) return true;
  if (isBlank(a) || isBlank(b)) return false;
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== null && nb !== null) return Math.abs(na - nb) <= (m.tolerance ?? 0) + 1e-9;
  const sa = String(a).trim();
  const sb = String(b).trim();
  return m.caseInsensitive ? sa.toLowerCase() === sb.toLowerCase() : sa === sb;
}

/**
 * Key-based record matching between Source A and Source B.
 * Key fields are expressed with Source A column names and translated through the mapping.
 */
export function reconcile(
  job: Pick<ReconciliationJob, 'keyFields' | 'mappings'>,
  rowsA: Row[],
  rowsB: Row[],
): { summary: ReconciliationSummary; discrepancies: Discrepancy[] } {
  const targetOf = (field: string) => job.mappings.find((m) => m.sourceField === field)?.targetField ?? field;
  const keyA = (r: Row) => job.keyFields.map((f) => String(r[f] ?? '')).join(' / ');
  const keyB = (r: Row) => job.keyFields.map((f) => String(r[targetOf(f)] ?? '')).join(' / ');

  const discrepancies: Discrepancy[] = [];
  const index = (rows: Row[], keyFn: (r: Row) => string, side: 'A' | 'B') => {
    const map = new Map<string, Row>();
    const counts = new Map<string, number>();
    for (const r of rows) {
      const k = keyFn(r);
      counts.set(k, (counts.get(k) ?? 0) + 1);
      if (!map.has(k)) map.set(k, r);
    }
    for (const [k, c] of counts) {
      if (c > 1) {
        discrepancies.push({
          id: newId('dsc'), type: 'duplicate', key: k, side,
          description: `Key ${k} appears ${c} times in Source ${side}`,
        });
      }
    }
    return map;
  };

  const mapA = index(rowsA, keyA, 'A');
  const mapB = index(rowsB, keyB, 'B');
  const compared = job.mappings.filter((m) => m.compare && !job.keyFields.includes(m.sourceField));
  const fieldMismatches = new Map<string, number>(compared.map((m) => [m.sourceField, 0]));

  let matched = 0;
  let mismatchedRecords = 0;
  for (const [k, a] of mapA) {
    const b = mapB.get(k);
    if (!b) {
      discrepancies.push({ id: newId('dsc'), type: 'missing', key: k, side: 'B', description: `Record ${k} exists in Source A but is missing in Source B` });
      continue;
    }
    let recordOk = true;
    for (const m of compared) {
      const va = a[m.sourceField];
      const vb = b[m.targetField];
      if (!valuesEqual(va, vb, m)) {
        recordOk = false;
        fieldMismatches.set(m.sourceField, (fieldMismatches.get(m.sourceField) ?? 0) + 1);
        discrepancies.push({
          id: newId('dsc'), type: 'mismatch', key: k, field: m.sourceField, valueA: va ?? null, valueB: vb ?? null,
          description: `${m.sourceField}: ${fmt(va)} ≠ ${fmt(vb)}`,
        });
      }
    }
    if (recordOk) matched++;
    else mismatchedRecords++;
  }
  for (const [k] of mapB) {
    if (!mapA.has(k)) {
      discrepancies.push({ id: newId('dsc'), type: 'extra', key: k, side: 'B', description: `Record ${k} exists only in Source B` });
    }
  }

  const count = (t: Discrepancy['type']) => discrepancies.filter((d) => d.type === t).length;
  const summary: ReconciliationSummary = {
    totalA: rowsA.length,
    totalB: rowsB.length,
    matched,
    missing: count('missing'),
    extra: count('extra'),
    mismatched: mismatchedRecords,
    duplicates: count('duplicate'),
    matchRate: mapA.size ? Math.round((matched / mapA.size) * 1000) / 10 : 0,
    fieldBreakdown: [...fieldMismatches].map(([field, mismatches]) => ({ field, mismatches })).sort((x, y) => y.mismatches - x.mismatches),
  };
  return { summary, discrepancies };
}

export function runJob(job: ReconciliationJob, rowsA: Row[] | undefined, rowsB: Row[] | undefined, at = new Date()): ReconciliationRun {
  const started = performance.now();
  if (!rowsA || !rowsB) {
    return {
      id: newId('run'), jobId: job.id, startedAt: at.toISOString(), durationMs: 0, status: 'failed', discrepancies: [],
      summary: { totalA: 0, totalB: 0, matched: 0, missing: 0, extra: 0, mismatched: 0, duplicates: 0, matchRate: 0, fieldBreakdown: [] },
    };
  }
  const { summary, discrepancies } = reconcile(job, rowsA, rowsB);
  return {
    id: newId('run'),
    jobId: job.id,
    startedAt: at.toISOString(),
    durationMs: Math.max(5, Math.round(performance.now() - started + (rowsA.length + rowsB.length) * 0.6)),
    status: 'completed',
    summary,
    discrepancies,
  };
}
