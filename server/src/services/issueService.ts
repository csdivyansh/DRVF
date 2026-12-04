import type { Discrepancy, EntityName, ExceptionIssue, ReconciliationJob, ReconciliationRun, RuleExecution, Severity } from '@drvf/shared';
import { db } from '../data/store.js';
import { newId } from '../utils/helpers.js';
import { recordAudit, SYSTEM_ACTOR } from './auditService.js';

const SINGULAR: Record<EntityName, string> = {
  properties: 'property', buildings: 'building', tenants: 'tenant', leases: 'lease', spaces: 'space', occupancy: 'occupancy record',
};

const MAX_ISSUES_PER_EXECUTION = 6;
const MAX_ISSUES_PER_RUN = 12;

const nextCode = () => `EXC-${++db.issueSeq}`;

const sourceName = (id: string) => db.dataSources.find((d) => d.id === id)?.name ?? id;

function discrepancySeverity(d: Discrepancy, entity: EntityName): Severity {
  if (d.type === 'duplicate') return entity === 'tenants' || entity === 'leases' ? 'critical' : 'high';
  if (d.type === 'missing') return entity === 'properties' || entity === 'leases' ? 'critical' : 'high';
  if (d.type === 'extra') return 'medium';
  if (d.field && /(area|rent|value|amount)/i.test(d.field)) return 'high';
  return d.field && /(name|email|rating)/i.test(d.field) ? 'low' : 'medium';
}

function discrepancyTitle(d: Discrepancy, job: ReconciliationJob): string {
  const noun = SINGULAR[job.entity];
  switch (d.type) {
    case 'missing': return `Missing ${noun} ${d.key} in ${sourceName(job.sourceBId)}`;
    case 'extra': return `Unexpected ${noun} ${d.key} in ${sourceName(job.sourceBId)}`;
    case 'duplicate': return `Duplicate ${noun} ${d.key} in Source ${d.side}`;
    default: return `${d.field?.includes('area') ? 'Area' : 'Value'} mismatch on ${noun} ${d.key} (${d.field})`;
  }
}

export function issuesFromExecution(exe: RuleExecution, createdAt = exe.executedAt): ExceptionIssue[] {
  if (exe.status !== 'failed') return [];
  const created = exe.samples.slice(0, MAX_ISSUES_PER_EXECUTION).flatMap((s) => {
    const duplicate = db.issues.some((i) => i.ruleId === exe.ruleId && i.recordKey === s.recordKey && i.status !== 'resolved' && i.status !== 'dismissed');
    if (duplicate) return [];
    const issue: ExceptionIssue = {
      id: newId('iss'),
      code: nextCode(),
      title: `${exe.ruleName} — ${SINGULAR[exe.entity]} ${s.recordKey}`,
      description: `${s.reason}. Field "${s.field}" holds value ${JSON.stringify(s.value)} in ${sourceName(exe.dataSourceId)}.`,
      origin: 'validation',
      severity: exe.severity,
      status: 'open',
      entity: exe.entity,
      recordKey: s.recordKey,
      dataSourceId: exe.dataSourceId,
      ruleId: exe.ruleId,
      createdAt,
      updatedAt: createdAt,
      dueAt: dueDate(createdAt, exe.severity),
    };
    db.issues.push(issue);
    recordAudit('issue', issue.id, 'created', SYSTEM_ACTOR, `Raised by validation rule "${exe.ruleName}"`, createdAt);
    return [issue];
  });
  return created;
}

export function issuesFromRun(run: ReconciliationRun, job: ReconciliationJob, createdAt = run.startedAt): ExceptionIssue[] {
  const priority: Record<Discrepancy['type'], number> = { duplicate: 0, missing: 1, mismatch: 2, extra: 3 };
  const picked = [...run.discrepancies].sort((a, b) => priority[a.type] - priority[b.type]).slice(0, MAX_ISSUES_PER_RUN);
  return picked.flatMap((d) => {
    const exists = db.issues.some((i) => i.jobId === job.id && i.recordKey === d.key && i.title === discrepancyTitle(d, job) && i.status !== 'resolved');
    if (exists) return [];
    const severity = discrepancySeverity(d, job.entity);
    const issue: ExceptionIssue = {
      id: newId('iss'),
      code: nextCode(),
      title: discrepancyTitle(d, job),
      description: `${d.description}. Detected by reconciliation job "${job.name}".`,
      origin: 'reconciliation',
      severity,
      status: 'open',
      entity: job.entity,
      recordKey: d.key,
      dataSourceId: d.side === 'A' ? job.sourceAId : job.sourceBId,
      jobId: job.id,
      createdAt,
      updatedAt: createdAt,
      dueAt: dueDate(createdAt, severity),
    };
    db.issues.push(issue);
    recordAudit('issue', issue.id, 'created', SYSTEM_ACTOR, `Raised by reconciliation job "${job.name}"`, createdAt);
    return [issue];
  });
}

function dueDate(fromIso: string, severity: Severity) {
  const days = { critical: 1, high: 3, medium: 7, low: 14 }[severity];
  return new Date(new Date(fromIso).getTime() + days * 86_400_000).toISOString();
}
