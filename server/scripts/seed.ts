/**
 * Loads the full demo workspace (users, sources, staged records, rules, executions,
 * jobs, runs, discrepancies, issues, audit log and the normalized real-estate domain)
 * into PostgreSQL. Run `npm run db:migrate` first.
 */
import pg from 'pg';
import { env } from '../src/config/env.js';
import { db } from '../src/data/store.js';
import { seedDatabase } from '../src/data/seed.js';
import { ENTITY_KEYS, type EntityName } from '@drvf/shared';

type Client = pg.PoolClient;

async function insertMany(client: Client, table: string, columns: string[], rows: unknown[][], chunk = 500) {
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk);
    const params: unknown[] = [];
    const values = slice
      .map((row) => `(${row.map((v) => { params.push(v); return `$${params.length}`; }).join(',')})`)
      .join(',');
    await client.query(`INSERT INTO ${table} (${columns.join(',')}) VALUES ${values} ON CONFLICT DO NOTHING`, params);
  }
}

const json = (v: unknown) => (v === undefined ? null : JSON.stringify(v));

async function main() {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  seedDatabase();
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`TRUNCATE audit_log, exception_issues, discrepancies, reconciliation_runs, job_field_mappings,
      reconciliation_jobs, rule_executions, validation_rules, source_records, data_sources, users, app_settings,
      realestate.occupancy_snapshots, realestate.lease_agreements, realestate.space_allocations, realestate.spaces,
      realestate.tenants, realestate.buildings, realestate.properties RESTART IDENTITY CASCADE`);

    await insertMany(client, 'users', ['id', 'name', 'email', 'password_hash', 'role', 'title', 'avatar_color'],
      db.users.map((u) => [u.id, u.name, u.email, u.passwordHash, u.role, u.title, u.avatarColor]));

    await insertMany(client, 'data_sources',
      ['id', 'name', 'type', 'description', 'host', 'port', 'database_name', 'username', 'schema_name', 'file_name', 'file_size', 'status', 'entities', 'record_count', 'last_synced_at', 'last_tested_at', 'created_at', 'updated_at'],
      db.dataSources.map((s) => [s.id, s.name, s.type, s.description, s.host ?? null, s.port ?? null, s.database ?? null, s.username ?? null, s.schema ?? null, s.fileName ?? null, s.fileSize ?? null, s.status, s.entities, s.recordCount, s.lastSyncedAt ?? null, s.lastTestedAt ?? null, s.createdAt, s.updatedAt]));

    const staged: unknown[][] = [];
    for (const [sourceId, data] of db.datasets) {
      for (const [entity, rows] of Object.entries(data)) {
        const key = ENTITY_KEYS[entity as EntityName];
        for (const r of rows ?? []) staged.push([sourceId, entity, String(r[key] ?? r.PROPERTY_CODE ?? ''), JSON.stringify(r)]);
      }
    }
    await insertMany(client, 'source_records', ['data_source_id', 'entity', 'record_key', 'payload'], staged);

    await insertMany(client, 'validation_rules',
      ['id', 'name', 'description', 'type', 'data_source_id', 'entity', 'field', 'config', 'severity', 'enabled', 'created_by', 'last_run_at', 'last_status', 'last_failed_count', 'created_at', 'updated_at'],
      db.rules.map((r) => [r.id, r.name, r.description, r.type, r.dataSourceId, r.entity, r.field, json(r.config), r.severity, r.enabled, r.createdBy, r.lastRunAt ?? null, r.lastStatus ?? null, r.lastFailedCount ?? null, r.createdAt, r.updatedAt]));

    await insertMany(client, 'rule_executions',
      ['id', 'rule_id', 'rule_name', 'rule_type', 'data_source_id', 'entity', 'severity', 'status', 'records_scanned', 'failed_records', 'duration_ms', 'executed_at', 'executed_by', 'samples', 'error_message'],
      db.executions.map((e) => [e.id, e.ruleId, e.ruleName, e.ruleType, e.dataSourceId, e.entity, e.severity, e.status, e.recordsScanned, e.failedRecords, e.durationMs, e.executedAt, e.executedBy, json(e.samples), e.errorMessage ?? null]));

    await insertMany(client, 'reconciliation_jobs',
      ['id', 'name', 'description', 'source_a_id', 'source_b_id', 'entity', 'key_fields', 'status', 'schedule', 'created_by', 'last_run_at', 'last_summary', 'created_at', 'updated_at'],
      db.jobs.map((j) => [j.id, j.name, j.description, j.sourceAId, j.sourceBId, j.entity, j.keyFields, j.status, j.schedule, j.createdBy, j.lastRunAt ?? null, json(j.lastSummary), j.createdAt, j.updatedAt]));

    await insertMany(client, 'job_field_mappings', ['job_id', 'position', 'source_field', 'target_field', 'compare', 'tolerance', 'case_insensitive'],
      db.jobs.flatMap((j) => j.mappings.map((m, i) => [j.id, i, m.sourceField, m.targetField, m.compare, m.tolerance ?? null, m.caseInsensitive ?? false])));

    await insertMany(client, 'reconciliation_runs',
      ['id', 'job_id', 'status', 'started_at', 'duration_ms', 'total_a', 'total_b', 'matched', 'missing', 'extra', 'mismatched', 'duplicates', 'match_rate', 'field_breakdown'],
      db.runs.map((r) => [r.id, r.jobId, r.status, r.startedAt, r.durationMs, r.summary.totalA, r.summary.totalB, r.summary.matched, r.summary.missing, r.summary.extra, r.summary.mismatched, r.summary.duplicates, r.summary.matchRate, json(r.summary.fieldBreakdown)]));

    await insertMany(client, 'discrepancies', ['id', 'run_id', 'type', 'record_key', 'field', 'value_a', 'value_b', 'side', 'description'],
      db.runs.flatMap((r) => r.discrepancies.map((d) => [d.id, r.id, d.type, d.key, d.field ?? null, json(d.valueA), json(d.valueB), d.side ?? null, d.description])));

    await insertMany(client, 'exception_issues',
      ['id', 'code', 'title', 'description', 'origin', 'severity', 'status', 'entity', 'record_key', 'data_source_id', 'rule_id', 'job_id', 'assignee_id', 'resolution', 'due_at', 'resolved_at', 'created_at', 'updated_at'],
      db.issues.map((i) => [i.id, i.code, i.title, i.description, i.origin, i.severity, i.status, i.entity, i.recordKey, i.dataSourceId, i.ruleId ?? null, i.jobId ?? null, i.assigneeId ?? null, i.resolution ?? null, i.dueAt ?? null, i.resolvedAt ?? null, i.createdAt, i.updatedAt]));

    await insertMany(client, 'audit_log', ['id', 'entity_type', 'entity_id', 'action', 'actor_id', 'actor_name', 'details', 'created_at'],
      db.audit.map((a) => [a.id, a.entityType, a.entityId, a.action, a.actorId, a.actorName, a.details, a.timestamp]));

    await client.query('INSERT INTO app_settings (id, settings) VALUES (1, $1)', [json(db.settings)]);

    // Normalized real-estate domain (system of record)
    const sor = db.datasets.get('ds_yardi')!;
    const cols = (rows: Record<string, unknown>[]) => {
      const keys = Object.keys(rows[0] ?? {});
      return { keys, values: rows.map((r) => keys.map((k) => r[k] ?? null)) };
    };
    for (const [entity, table] of [
      ['properties', 'realestate.properties'], ['buildings', 'realestate.buildings'], ['tenants', 'realestate.tenants'],
      ['spaces', 'realestate.spaces'], ['leases', 'realestate.lease_agreements'], ['occupancy', 'realestate.occupancy_snapshots'],
    ] as const) {
      const { keys, values } = cols(sor[entity] ?? []);
      await insertMany(client, table, keys, values);
    }
    await client.query(`INSERT INTO realestate.space_allocations (space_id, tenant_id, allocation_pct)
      SELECT space_id, allocated_to, allocation_pct FROM realestate.spaces WHERE allocated_to IS NOT NULL`);

    await client.query('COMMIT');
    console.log(`✔ Seeded ${db.users.length} users, ${db.dataSources.length} sources, ${staged.length} staged records, ${db.rules.length} rules, ${db.executions.length} executions, ${db.jobs.length} jobs, ${db.runs.length} runs, ${db.issues.length} issues, ${db.audit.length} audit entries`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('❌ Seed failed:', err.message);
  process.exit(1);
});
