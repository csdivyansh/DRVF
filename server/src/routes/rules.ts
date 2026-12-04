import { Router } from 'express';
import { z } from 'zod';
import type { EntityName, ValidationRule } from '@drvf/shared';
import { ENTITY_FIELDS } from '@drvf/shared';
import { datasetRows, db } from '../data/store.js';
import { actorOf, asyncHandler, HttpError, notFound, parseBody } from '../middleware/http.js';
import { recordAudit } from '../services/auditService.js';
import { issuesFromExecution } from '../services/issueService.js';
import { compileSqlPredicate, executeRule } from '../services/validationEngine.js';
import { newId, nowIso } from '../utils/helpers.js';

const router = Router();
const ENTITIES = Object.keys(ENTITY_FIELDS) as [EntityName, ...EntityName[]];

const RuleSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    description: z.string().max(500).optional().default(''),
    type: z.enum(['null_check', 'duplicate_check', 'data_type_check', 'range_check', 'regex', 'custom_sql']),
    dataSourceId: z.string().min(1, 'Select a data source'),
    entity: z.enum(ENTITIES),
    field: z.string().min(1, 'Select a field'),
    severity: z.enum(['critical', 'high', 'medium', 'low']),
    enabled: z.boolean().optional().default(true),
    config: z
      .object({
        min: z.number().optional(),
        max: z.number().optional(),
        pattern: z.string().optional(),
        dataType: z.enum(['string', 'integer', 'decimal', 'date', 'boolean', 'email']).optional(),
        sql: z.string().optional(),
        compositeFields: z.array(z.string()).optional(),
      })
      .default({}),
  })
  .superRefine((r, ctx) => {
    if (!db.dataSources.some((d) => d.id === r.dataSourceId)) ctx.addIssue({ code: 'custom', path: ['dataSourceId'], message: 'Unknown data source' });
    if (r.type === 'range_check' && r.config.min === undefined && r.config.max === undefined) {
      ctx.addIssue({ code: 'custom', path: ['config'], message: 'Provide a minimum and/or maximum' });
    }
    if (r.type === 'range_check' && r.config.min !== undefined && r.config.max !== undefined && r.config.min > r.config.max) {
      ctx.addIssue({ code: 'custom', path: ['config'], message: 'Minimum cannot exceed maximum' });
    }
    if (r.type === 'regex') {
      try { new RegExp(r.config.pattern ?? ''); } catch { ctx.addIssue({ code: 'custom', path: ['config'], message: 'Invalid regular expression' }); }
      if (!r.config.pattern) ctx.addIssue({ code: 'custom', path: ['config'], message: 'Pattern is required' });
    }
    if (r.type === 'data_type_check' && !r.config.dataType) ctx.addIssue({ code: 'custom', path: ['config'], message: 'Data type is required' });
    if (r.type === 'custom_sql') {
      try { compileSqlPredicate(r.config.sql ?? ''); } catch (e) { ctx.addIssue({ code: 'custom', path: ['config'], message: (e as Error).message }); }
    }
  });

const findRule = (id: string) => {
  const r = db.rules.find((x) => x.id === id);
  if (!r) throw notFound('Validation rule');
  return r;
};

function run(rule: ValidationRule, actorName: string) {
  const exe = executeRule(rule, datasetRows(rule.dataSourceId, rule.entity), actorName);
  db.executions.push(exe);
  Object.assign(rule, { lastRunAt: exe.executedAt, lastStatus: exe.status, lastFailedCount: exe.failedRecords });
  const issues = db.settings.autoCreateIssues ? issuesFromExecution(exe) : [];
  return { execution: exe, issuesCreated: issues.length };
}

router.get('/', (_req, res) => {
  res.json([...db.rules].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
});

router.get('/executions', (req, res) => {
  const { ruleId, limit = '100' } = req.query as Record<string, string>;
  const rows = db.executions
    .filter((e) => !ruleId || e.ruleId === ruleId)
    .sort((a, b) => b.executedAt.localeCompare(a.executedAt))
    .slice(0, Math.min(Number(limit) || 100, 1000));
  res.json(rows);
});

router.post('/run-all', asyncHandler((req, res) => {
  const results = db.rules.filter((r) => r.enabled).map((r) => run(r, actorOf(req).name));
  const failed = results.filter((r) => r.execution.status !== 'passed').length;
  recordAudit('rule', 'all', 'batch_executed', actorOf(req), `Executed ${results.length} rules — ${failed} with violations`);
  res.json({ executed: results.length, failed, issuesCreated: results.reduce((s, r) => s + r.issuesCreated, 0) });
}));

router.get('/:id', (req, res) => {
  res.json(findRule(req.params.id));
});

router.post('/', asyncHandler((req, res) => {
  const input = parseBody(RuleSchema, req.body);
  const ts = nowIso();
  const rule: ValidationRule = { ...input, id: newId('rul'), createdBy: actorOf(req).name, createdAt: ts, updatedAt: ts };
  db.rules.push(rule);
  recordAudit('rule', rule.id, 'created', actorOf(req), `Created ${rule.type.replace('_', ' ')} rule "${rule.name}"`);
  res.status(201).json(rule);
}));

router.put('/:id', asyncHandler((req, res) => {
  const rule = findRule(req.params.id);
  const input = parseBody(RuleSchema, req.body);
  Object.assign(rule, input, { updatedAt: nowIso() });
  recordAudit('rule', rule.id, 'updated', actorOf(req), `Updated rule "${rule.name}"`);
  res.json(rule);
}));

router.patch('/:id/toggle', asyncHandler((req, res) => {
  const rule = findRule(req.params.id);
  rule.enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : !rule.enabled;
  rule.updatedAt = nowIso();
  recordAudit('rule', rule.id, rule.enabled ? 'enabled' : 'disabled', actorOf(req), `Rule "${rule.name}" ${rule.enabled ? 'enabled' : 'disabled'}`);
  res.json(rule);
}));

router.delete('/:id', asyncHandler((req, res) => {
  const rule = findRule(req.params.id);
  db.rules = db.rules.filter((r) => r.id !== rule.id);
  recordAudit('rule', rule.id, 'deleted', actorOf(req), `Deleted rule "${rule.name}"`);
  res.status(204).end();
}));

router.post('/:id/run', asyncHandler((req, res) => {
  const rule = findRule(req.params.id);
  if (!rule.enabled) throw new HttpError(409, 'Enable the rule before running it');
  const result = run(rule, actorOf(req).name);
  recordAudit('rule', rule.id, 'executed', actorOf(req), `Rule "${rule.name}" ${result.execution.status} — ${result.execution.failedRecords} violation(s)`);
  res.json(result);
}));

export default router;
