import { Router } from 'express';
import { z } from 'zod';
import type { ConnectionTestResult, DataSource, DataSourceInput, EntityName } from '@drvf/shared';
import { ENTITY_FIELDS } from '@drvf/shared';
import { db } from '../data/store.js';
import type { Row } from '../data/realEstate.js';
import { actorOf, asyncHandler, HttpError, notFound, parseBody } from '../middleware/http.js';
import { recordAudit } from '../services/auditService.js';
import { newId, nowIso, sleep } from '../utils/helpers.js';

const router = Router();

const TYPES = ['sqlserver', 'postgresql', 'mysql', 'csv', 'excel'] as const;
const ENTITIES = Object.keys(ENTITY_FIELDS) as [EntityName, ...EntityName[]];

const DataSourceSchema = z
  .object({
    name: z.string().trim().min(3, 'Name must be at least 3 characters').max(120),
    type: z.enum(TYPES),
    description: z.string().max(500).optional().default(''),
    host: z.string().trim().optional(),
    port: z.coerce.number().int().min(1).max(65535).optional(),
    database: z.string().trim().optional(),
    username: z.string().trim().optional(),
    password: z.string().optional(),
    schema: z.string().trim().optional(),
    fileName: z.string().optional(),
    fileSize: z.number().optional(),
    entities: z.array(z.enum(ENTITIES)).optional(),
  })
  .superRefine((v, ctx) => {
    const isFile = v.type === 'csv' || v.type === 'excel';
    if (!isFile && !v.host) ctx.addIssue({ code: 'custom', path: ['host'], message: 'Host is required' });
    if (!isFile && !v.database) ctx.addIssue({ code: 'custom', path: ['database'], message: 'Database is required' });
  });

const UploadSchema = z.object({
  entity: z.enum(ENTITIES),
  fileName: z.string().min(1),
  fileSize: z.number().nonnegative(),
  rows: z.array(z.record(z.unknown())).max(200_000),
});

const findSource = (id: string) => {
  const s = db.dataSources.find((d) => d.id === id);
  if (!s) throw notFound('Data source');
  return s;
};

const VERSIONS: Record<string, string> = {
  postgresql: 'PostgreSQL 16.4 on x86_64-pc-linux-gnu',
  sqlserver: 'Microsoft SQL Server 2022 (RTM-CU14) 16.0.4135.4',
  mysql: 'MySQL 8.0.39 Community Server',
};

/** Simulated connectivity probe — deterministic failures for clearly invalid hosts. */
async function probe(input: Partial<DataSourceInput>): Promise<ConnectionTestResult> {
  const latency = 120 + Math.round(Math.random() * 380);
  await sleep(Math.min(latency, 900));
  const testedAt = nowIso();
  if (input.type === 'csv' || input.type === 'excel') {
    return input.fileName
      ? { success: true, latencyMs: 4, message: `File "${input.fileName}" is readable`, testedAt }
      : { success: false, latencyMs: 0, message: 'No file has been uploaded for this source', testedAt };
  }
  const host = input.host ?? '';
  if (!host || /legacy|invalid|offline|\s/.test(host)) {
    return { success: false, latencyMs: latency, message: `Login timeout expired — unable to reach ${host || 'host'}:${input.port ?? ''}`, testedAt };
  }
  if (!input.username) return { success: false, latencyMs: latency, message: 'Authentication failed: username is required', testedAt };
  return { success: true, latencyMs: latency, message: `Connected to ${input.database} on ${host}`, serverVersion: VERSIONS[input.type ?? 'postgresql'], testedAt };
}

router.get('/', (_req, res) => {
  res.json([...db.dataSources].sort((a, b) => a.name.localeCompare(b.name)));
});

router.get('/:id', (req, res) => {
  res.json(findSource(req.params.id));
});

router.get('/:id/fields', (req, res) => {
  const src = findSource(req.params.id);
  const entity = req.query.entity as EntityName;
  const rows = db.datasets.get(src.id)?.[entity];
  const fields = rows?.length ? Object.keys(rows[0]) : ENTITY_FIELDS[entity] ?? [];
  res.json(fields);
});

router.get('/:id/preview', (req, res) => {
  const src = findSource(req.params.id);
  const entity = (req.query.entity as EntityName) ?? src.entities[0];
  const rows = db.datasets.get(src.id)?.[entity] ?? [];
  res.json({ entity, total: rows.length, rows: rows.slice(0, 50) });
});

router.post('/', asyncHandler((req, res) => {
  const input = parseBody(DataSourceSchema, req.body);
  const { password: _pw, ...rest } = input;
  const ts = nowIso();
  const source: DataSource = {
    ...rest,
    id: newId('ds'),
    status: 'untested',
    entities: rest.entities ?? [],
    recordCount: 0,
    createdAt: ts,
    updatedAt: ts,
  };
  db.dataSources.push(source);
  db.datasets.set(source.id, {});
  recordAudit('data_source', source.id, 'created', actorOf(req), `Created ${source.type.toUpperCase()} data source "${source.name}"`);
  res.status(201).json(source);
}));

router.put('/:id', asyncHandler((req, res) => {
  const src = findSource(req.params.id);
  const input = parseBody(DataSourceSchema, req.body);
  const { password: _pw, ...rest } = input;
  Object.assign(src, rest, { entities: rest.entities ?? src.entities, updatedAt: nowIso() });
  recordAudit('data_source', src.id, 'updated', actorOf(req), `Updated data source "${src.name}"`);
  res.json(src);
}));

router.delete('/:id', asyncHandler((req, res) => {
  const src = findSource(req.params.id);
  const usedByJobs = db.jobs.filter((j) => j.sourceAId === src.id || j.sourceBId === src.id);
  if (usedByJobs.length) throw new HttpError(409, `Data source is used by ${usedByJobs.length} reconciliation job(s): ${usedByJobs.map((j) => j.name).join(', ')}`);
  db.dataSources = db.dataSources.filter((d) => d.id !== src.id);
  db.datasets.delete(src.id);
  const removedRules = db.rules.filter((r) => r.dataSourceId === src.id).length;
  db.rules = db.rules.filter((r) => r.dataSourceId !== src.id);
  recordAudit('data_source', src.id, 'deleted', actorOf(req), `Deleted data source "${src.name}"${removedRules ? ` and ${removedRules} rule(s)` : ''}`);
  res.status(204).end();
}));

router.post('/test', asyncHandler(async (req, res) => {
  res.json(await probe(req.body as Partial<DataSourceInput>));
}));

router.post('/:id/test', asyncHandler(async (req, res) => {
  const src = findSource(req.params.id);
  const result = await probe(src);
  src.status = result.success ? 'connected' : 'error';
  src.lastTestedAt = result.testedAt;
  if (result.success && src.type !== 'csv' && src.type !== 'excel') src.lastSyncedAt = result.testedAt;
  recordAudit('data_source', src.id, result.success ? 'connection_ok' : 'connection_failed', actorOf(req), result.message);
  res.json(result);
}));

router.post('/:id/upload', asyncHandler((req, res) => {
  const src = findSource(req.params.id);
  if (src.type !== 'csv' && src.type !== 'excel') throw new HttpError(400, 'Uploads are only supported for CSV and Excel sources');
  const { entity, fileName, fileSize, rows } = parseBody(UploadSchema, req.body);
  if (!rows.length) throw new HttpError(400, 'The uploaded file contains no data rows');
  const data = db.datasets.get(src.id) ?? {};
  data[entity] = rows as Row[];
  db.datasets.set(src.id, data);
  Object.assign(src, {
    fileName, fileSize, status: 'connected', updatedAt: nowIso(), lastSyncedAt: nowIso(),
    entities: Object.keys(data).filter((k) => data[k as EntityName]?.length) as EntityName[],
    recordCount: Object.values(data).reduce((s, r) => s + (r?.length ?? 0), 0),
  });
  recordAudit('data_source', src.id, 'file_uploaded', actorOf(req), `Uploaded ${fileName} (${rows.length} ${entity} rows)`);
  res.json(src);
}));

export default router;
