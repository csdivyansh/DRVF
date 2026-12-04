import { Router } from 'express';
import { z } from 'zod';
import type { EntityName, ReconciliationJob } from '@drvf/shared';
import { ENTITY_FIELDS } from '@drvf/shared';
import { datasetRows, db } from '../data/store.js';
import { actorOf, asyncHandler, HttpError, notFound, parseBody } from '../middleware/http.js';
import { recordAudit } from '../services/auditService.js';
import { issuesFromRun } from '../services/issueService.js';
import { runJob } from '../services/reconciliationEngine.js';
import { newId, nowIso } from '../utils/helpers.js';

const router = Router();
const ENTITIES = Object.keys(ENTITY_FIELDS) as [EntityName, ...EntityName[]];

const JobSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    description: z.string().max(500).optional().default(''),
    sourceAId: z.string().min(1, 'Select Source A'),
    sourceBId: z.string().min(1, 'Select Source B'),
    entity: z.enum(ENTITIES),
    keyFields: z.array(z.string()).min(1, 'Select at least one key field'),
    schedule: z.enum(['manual', 'hourly', 'daily', 'weekly']).default('manual'),
    mappings: z
      .array(
        z.object({
          sourceField: z.string().min(1),
          targetField: z.string().min(1),
          compare: z.boolean(),
          tolerance: z.number().min(0).optional(),
          caseInsensitive: z.boolean().optional(),
        }),
      )
      .min(1, 'Add at least one field mapping'),
  })
  .superRefine((j, ctx) => {
    if (j.sourceAId === j.sourceBId) ctx.addIssue({ code: 'custom', path: ['sourceBId'], message: 'Source B must differ from Source A' });
    for (const k of j.keyFields) {
      if (!j.mappings.some((m) => m.sourceField === k)) ctx.addIssue({ code: 'custom', path: ['keyFields'], message: `Key field "${k}" must be mapped` });
    }
  });

const findJob = (id: string) => {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) throw notFound('Reconciliation job');
  return j;
};

router.get('/jobs', (_req, res) => {
  res.json([...db.jobs].sort((a, b) => (b.lastRunAt ?? b.createdAt).localeCompare(a.lastRunAt ?? a.createdAt)));
});

router.get('/jobs/:id', (req, res) => {
  res.json(findJob(req.params.id));
});

router.post('/jobs', asyncHandler((req, res) => {
  const input = parseBody(JobSchema, req.body);
  const ts = nowIso();
  const job: ReconciliationJob = { ...input, id: newId('job'), status: 'draft', createdBy: actorOf(req).name, createdAt: ts, updatedAt: ts };
  db.jobs.push(job);
  recordAudit('job', job.id, 'created', actorOf(req), `Created reconciliation job "${job.name}"`);
  res.status(201).json(job);
}));

router.put('/jobs/:id', asyncHandler((req, res) => {
  const job = findJob(req.params.id);
  Object.assign(job, parseBody(JobSchema, req.body), { updatedAt: nowIso() });
  recordAudit('job', job.id, 'updated', actorOf(req), `Updated reconciliation job "${job.name}"`);
  res.json(job);
}));

router.delete('/jobs/:id', asyncHandler((req, res) => {
  const job = findJob(req.params.id);
  db.jobs = db.jobs.filter((j) => j.id !== job.id);
  db.runs = db.runs.filter((r) => r.jobId !== job.id);
  recordAudit('job', job.id, 'deleted', actorOf(req), `Deleted reconciliation job "${job.name}"`);
  res.status(204).end();
}));

router.post('/jobs/:id/run', asyncHandler((req, res) => {
  const job = findJob(req.params.id);
  const rowsA = datasetRows(job.sourceAId, job.entity);
  const rowsB = datasetRows(job.sourceBId, job.entity);
  if (!rowsA || !rowsB) throw new HttpError(422, `Entity "${job.entity}" is not available on ${!rowsA ? 'Source A' : 'Source B'}`);
  const run = runJob(job, rowsA, rowsB);
  db.runs.push(run);
  Object.assign(job, { status: run.status, lastRunAt: run.startedAt, lastSummary: run.summary, updatedAt: nowIso() });
  const issues = db.settings.autoCreateIssues ? issuesFromRun(run, job) : [];
  recordAudit('job', job.id, 'run_completed', actorOf(req), `Run completed — ${run.summary.matchRate}% match rate, ${run.discrepancies.length} discrepancies`);
  res.json({ run, issuesCreated: issues.length });
}));

router.get('/jobs/:id/runs', (req, res) => {
  findJob(req.params.id);
  const runs = db.runs
    .filter((r) => r.jobId === req.params.id)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map(({ discrepancies, ...r }) => ({ ...r, discrepancyCount: discrepancies.length }));
  res.json(runs);
});

router.get('/jobs/:id/latest-run', (req, res) => {
  findJob(req.params.id);
  const run = db.runs
    .filter((r) => r.jobId === req.params.id && r.discrepancies.length + r.summary.matched > 0)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  if (!run) throw notFound('Run');
  res.json(run);
});

router.get('/runs/:runId', (req, res) => {
  const run = db.runs.find((r) => r.id === req.params.runId);
  if (!run) throw notFound('Run');
  res.json(run);
});

export default router;
