import { createHash } from 'node:crypto';
import type { DataSource, EntityName, FieldMapping, ReconciliationJob, ReconciliationRun, RuleExecution, ValidationRule } from '@drvf/shared';
import { buildDemoDatasets, type Row } from './realEstate.js';
import { db, datasetRows, type UserRecord } from './store.js';
import { executeRule } from '../services/validationEngine.js';
import { runJob } from '../services/reconciliationEngine.js';
import { issuesFromExecution, issuesFromRun } from '../services/issueService.js';
import { recordAudit, SYSTEM_ACTOR } from '../services/auditService.js';
import { daysAgo, newId } from '../utils/helpers.js';

export const hashPassword = (pw: string) => createHash('sha256').update(`drvf::${pw}`).digest('hex');

/** Deterministic PRNG so the seeded history looks identical on every boot. */
function prng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
const rnd = prng(42);
const jitter = (base: number, spread: number) => base * (1 + (rnd() - 0.5) * spread);

const SAP_PROPERTY_COLUMNS: Record<string, string> = {
  property_id: 'PROPERTY_CODE', name: 'PROPERTY_NAME', address: 'STREET', city: 'CITY', state: 'REGION',
  property_type: 'USAGE_TYPE', total_area_sqft: 'GROSS_AREA', year_built: 'CONSTR_YEAR',
  acquisition_date: 'ACQ_DATE', market_value: 'BOOK_VALUE', manager_email: 'RESP_EMAIL',
};

const renameColumns = (rows: Row[], map: Record<string, string>) =>
  rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [map[k] ?? k, v])));

const mapAll = (fields: string[], overrides: Partial<Record<string, Partial<FieldMapping>>> = {}, rename: Record<string, string> = {}): FieldMapping[] =>
  fields.map((f) => ({ sourceField: f, targetField: rename[f] ?? f, compare: true, ...overrides[f] }));

function seedUsers() {
  const users: Omit<UserRecord, 'passwordHash'>[] = [
    { id: 'usr_admin', name: 'Aarav Mehta', email: 'admin@drvf.io', role: 'admin', title: 'Head of Data Governance', avatarColor: '#6366f1' },
    { id: 'usr_sophia', name: 'Sophia Chen', email: 'sophia.chen@drvf.io', role: 'data_steward', title: 'Senior Data Steward', avatarColor: '#0ea5e9' },
    { id: 'usr_marcus', name: 'Marcus Reed', email: 'marcus.reed@drvf.io', role: 'analyst', title: 'Data Quality Analyst', avatarColor: '#10b981' },
    { id: 'usr_priya', name: 'Priya Nair', email: 'priya.nair@drvf.io', role: 'data_steward', title: 'Lease Data Steward', avatarColor: '#f59e0b' },
    { id: 'usr_daniel', name: 'Daniel Okafor', email: 'daniel.okafor@drvf.io', role: 'analyst', title: 'Finance Systems Analyst', avatarColor: '#ec4899' },
    { id: 'usr_elena', name: 'Elena Rossi', email: 'elena.rossi@drvf.io', role: 'viewer', title: 'Portfolio Manager', avatarColor: '#8b5cf6' },
  ];
  db.users = users.map((u) => ({ ...u, passwordHash: hashPassword('Demo@123') }));
}

function seedDataSources() {
  const data = buildDemoDatasets();
  data.sap.properties = renameColumns(data.sap.properties ?? [], SAP_PROPERTY_COLUMNS);

  const count = (d: Record<string, Row[] | undefined>) => Object.values(d).reduce((s, rows) => s + (rows?.length ?? 0), 0);
  const created = daysAgo(120).toISOString();
  const sources: (Omit<DataSource, 'recordCount' | 'entities'> & { data: Record<string, Row[] | undefined> })[] = [
    { id: 'ds_yardi', name: 'Yardi Voyager — Portfolio Master', type: 'postgresql', description: 'System of record for properties, tenants, leases and occupancy.', host: 'yardi-prod.realtyco.internal', port: 5432, database: 'voyager', username: 'drvf_reader', schema: 'public', status: 'connected', lastSyncedAt: daysAgo(0, 6, 15).toISOString(), lastTestedAt: daysAgo(0, 6, 10).toISOString(), createdAt: created, updatedAt: created, data: data.yardi },
    { id: 'ds_sap', name: 'SAP RE-FX — Finance Ledger', type: 'sqlserver', description: 'Financial real-estate contracts and fixed-asset register.', host: 'sap-sql01.realtyco.internal', port: 1433, database: 'RE_FX_PRD', username: 'svc_drvf', schema: 'dbo', status: 'connected', lastSyncedAt: daysAgo(0, 6, 20).toISOString(), lastTestedAt: daysAgo(0, 6, 12).toISOString(), createdAt: created, updatedAt: created, data: data.sap },
    { id: 'ds_facility', name: 'FacilityOS — Space Planning', type: 'mysql', description: 'Space allocation and stacking plans maintained by Facilities.', host: 'facilityos-db.realtyco.cloud', port: 3306, database: 'facility_os', username: 'readonly', status: 'connected', lastSyncedAt: daysAgo(0, 5, 45).toISOString(), lastTestedAt: daysAgo(1, 9).toISOString(), createdAt: created, updatedAt: created, data: data.facility },
    { id: 'ds_sensors', name: 'IoT Occupancy Sensors Export', type: 'csv', description: 'Monthly badge & sensor occupancy snapshots exported from the BMS.', fileName: 'occupancy_snapshots_2026.csv', fileSize: 48_213, status: 'connected', lastSyncedAt: daysAgo(2, 11).toISOString(), createdAt: daysAgo(45).toISOString(), updatedAt: daysAgo(2, 11).toISOString(), data: data.sensors },
    { id: 'ds_excel', name: 'Lease Abstracts Q4 2026', type: 'excel', description: 'Manually maintained lease abstraction workbook from Legal.', fileName: 'Lease_Abstracts_Q4_2026.xlsx', fileSize: 186_520, status: 'connected', lastSyncedAt: daysAgo(4, 15).toISOString(), createdAt: daysAgo(30).toISOString(), updatedAt: daysAgo(4, 15).toISOString(), data: data.excel },
    { id: 'ds_legacy', name: 'Legacy Property DW (decommissioning)', type: 'sqlserver', description: 'Historical data warehouse — read-only, pending decommission.', host: 'legacy-dw.realtyco.internal', port: 1433, database: 'PROP_DW', username: 'dw_reader', schema: 'rpt', status: 'error', lastTestedAt: daysAgo(1, 8).toISOString(), createdAt: daysAgo(400).toISOString(), updatedAt: daysAgo(1, 8).toISOString(), data: {} },
  ];

  for (const { data: d, ...src } of sources) {
    db.datasets.set(src.id, d);
    db.dataSources.push({ ...src, entities: Object.keys(d).filter((k) => d[k]?.length) as EntityName[], recordCount: count(d) });
  }
}

function seedRules() {
  const at = daysAgo(90).toISOString();
  const r = (id: string, name: string, description: string, rest: Pick<ValidationRule, 'type' | 'dataSourceId' | 'entity' | 'field' | 'config' | 'severity'> & { enabled?: boolean }): ValidationRule => ({
    id, name, description, enabled: true, createdBy: 'Aarav Mehta', createdAt: at, updatedAt: at, ...rest,
  });
  db.rules = [
    r('rul_tenant_email_null', 'Tenant contact email required', 'Every tenant must have a primary contact email for billing notices.', { type: 'null_check', dataSourceId: 'ds_yardi', entity: 'tenants', field: 'contact_email', config: {}, severity: 'high' }),
    r('rul_prop_mgr_null', 'Property manager assigned', 'Each property must have a responsible property manager.', { type: 'null_check', dataSourceId: 'ds_yardi', entity: 'properties', field: 'manager_email', config: {}, severity: 'medium' }),
    r('rul_tenant_taxid_dup', 'Duplicate tenant tax ID', 'Detects the same legal entity onboarded more than once.', { type: 'duplicate_check', dataSourceId: 'ds_yardi', entity: 'tenants', field: 'tax_id', config: {}, severity: 'critical' }),
    r('rul_tenant_id_dup', 'Unique tenant identifier', 'Tenant IDs must be unique across the portfolio master.', { type: 'duplicate_check', dataSourceId: 'ds_yardi', entity: 'tenants', field: 'tenant_id', config: {}, severity: 'critical' }),
    r('rul_year_built_int', 'Year built is an integer', 'Construction year must be a 4-digit integer.', { type: 'data_type_check', dataSourceId: 'ds_yardi', entity: 'properties', field: 'year_built', config: { dataType: 'integer' }, severity: 'low' }),
    r('rul_excel_start_date', 'Lease start is a valid date', 'Abstracted lease start dates must be real calendar dates.', { type: 'data_type_check', dataSourceId: 'ds_excel', entity: 'leases', field: 'start_date', config: { dataType: 'date' }, severity: 'high' }),
    r('rul_occ_pct_range', 'Occupancy between 0–100%', 'Occupancy percentage must be within 0 and 100.', { type: 'range_check', dataSourceId: 'ds_yardi', entity: 'occupancy', field: 'occupancy_pct', config: { min: 0, max: 100 }, severity: 'high' }),
    r('rul_rent_positive', 'Monthly rent is positive', 'Rent must be greater than zero and below the portfolio cap.', { type: 'range_check', dataSourceId: 'ds_yardi', entity: 'leases', field: 'monthly_rent', config: { min: 0, max: 500_000 }, severity: 'critical' }),
    r('rul_tenant_email_fmt', 'Tenant email format', 'Contact emails must be RFC-style addresses.', { type: 'regex', dataSourceId: 'ds_yardi', entity: 'tenants', field: 'contact_email', config: { pattern: '^[^\\s@]+@[^\\s@]+\\.[a-z]{2,}$' }, severity: 'medium' }),
    r('rul_mgr_domain', 'Manager email on corporate domain', 'Property managers must use the @realtyco.com domain.', { type: 'regex', dataSourceId: 'ds_yardi', entity: 'properties', field: 'manager_email', config: { pattern: '^[a-z.]+@realtyco\\.com$' }, severity: 'low' }),
    r('rul_lease_dates', 'Lease end date after start date', 'Flags leases whose expiry precedes commencement.', { type: 'custom_sql', dataSourceId: 'ds_yardi', entity: 'leases', field: 'end_date', config: { sql: 'SELECT * FROM leases WHERE end_date < start_date' }, severity: 'critical' }),
    r('rul_alloc_pct', 'Space allocation ≤ 100%', 'A space cannot be allocated beyond its full capacity.', { type: 'range_check', dataSourceId: 'ds_facility', entity: 'spaces', field: 'allocation_pct', config: { min: 0, max: 100 }, severity: 'medium' }),
    r('rul_excel_lease_dup', 'Duplicate lease abstract', 'Each lease should be abstracted exactly once.', { type: 'duplicate_check', dataSourceId: 'ds_excel', entity: 'leases', field: 'lease_id', config: {}, severity: 'high' }),
    r('rul_occ_negative', 'Occupied & vacant area non-negative', 'Area figures can never be negative.', { type: 'custom_sql', dataSourceId: 'ds_yardi', entity: 'occupancy', field: 'vacant_sqft', config: { sql: 'SELECT * FROM occupancy WHERE vacant_sqft < 0 OR occupied_sqft < 0' }, severity: 'medium' }),
    r('rul_rentable_gross', 'Rentable area ≤ gross area', 'Rentable area may not exceed the gross building area.', { type: 'custom_sql', dataSourceId: 'ds_yardi', entity: 'buildings', field: 'rentable_area_sqft', config: { sql: 'SELECT * FROM buildings WHERE rentable_area_sqft > gross_area_sqft' }, severity: 'high' }),
    r('rul_phone_fmt', 'Tenant phone format (NANP)', 'Phone numbers must follow +1-XXX-XXX-XXXX.', { type: 'regex', dataSourceId: 'ds_yardi', entity: 'tenants', field: 'phone', config: { pattern: '^\\+1-\\d{3}-\\d{3}-\\d{4}$' }, severity: 'low', enabled: false }),
  ];
}

function seedJobs() {
  const at = daysAgo(80).toISOString();
  const j = (id: string, name: string, description: string, rest: Pick<ReconciliationJob, 'sourceAId' | 'sourceBId' | 'entity' | 'keyFields' | 'mappings' | 'schedule'>): ReconciliationJob => ({
    id, name, description, status: 'completed', createdBy: 'Sophia Chen', createdAt: at, updatedAt: at, ...rest,
  });
  db.jobs = [
    j('job_props', 'Property Master: Yardi ↔ SAP', 'Validates the property register between operations and finance.', {
      sourceAId: 'ds_yardi', sourceBId: 'ds_sap', entity: 'properties', keyFields: ['property_id'], schedule: 'daily',
      mappings: mapAll(['property_id', 'name', 'city', 'property_type', 'total_area_sqft', 'market_value'], { market_value: { tolerance: 1000 } }, SAP_PROPERTY_COLUMNS),
    }),
    j('job_buildings', 'Building Areas: Yardi ↔ SAP', 'Gross and rentable area alignment for each building.', {
      sourceAId: 'ds_yardi', sourceBId: 'ds_sap', entity: 'buildings', keyFields: ['building_id'], schedule: 'daily',
      mappings: mapAll(['building_id', 'property_id', 'floors', 'gross_area_sqft', 'rentable_area_sqft'], { rentable_area_sqft: { tolerance: 50 } }),
    }),
    j('job_tenants', 'Tenant Registry: Yardi ↔ SAP', 'Tenant master data and credit ratings.', {
      sourceAId: 'ds_yardi', sourceBId: 'ds_sap', entity: 'tenants', keyFields: ['tenant_id'], schedule: 'daily',
      mappings: mapAll(['tenant_id', 'company_name', 'tax_id', 'credit_rating', 'contact_email'], { company_name: { caseInsensitive: true } }),
    }),
    j('job_leases', 'Lease Financials: Yardi ↔ SAP', 'Rent roll, lease terms and statuses.', {
      sourceAId: 'ds_yardi', sourceBId: 'ds_sap', entity: 'leases', keyFields: ['lease_id'], schedule: 'daily',
      mappings: mapAll(['lease_id', 'tenant_id', 'start_date', 'end_date', 'monthly_rent', 'status']),
    }),
    j('job_spaces', 'Space Allocation: Yardi ↔ FacilityOS', 'Unit areas and allocations vs. stacking plans.', {
      sourceAId: 'ds_yardi', sourceBId: 'ds_facility', entity: 'spaces', keyFields: ['space_id'], schedule: 'daily',
      mappings: mapAll(['space_id', 'building_id', 'area_sqft', 'allocated_to', 'allocation_pct'], { area_sqft: { tolerance: 5 } }),
    }),
    j('job_occupancy', 'Occupancy: Yardi ↔ IoT Sensors', 'Reported occupancy vs. measured sensor occupancy.', {
      sourceAId: 'ds_yardi', sourceBId: 'ds_sensors', entity: 'occupancy', keyFields: ['record_id'], schedule: 'daily',
      mappings: mapAll(['record_id', 'building_id', 'occupancy_pct', 'headcount'], { occupancy_pct: { tolerance: 1 }, headcount: { tolerance: 5 } }),
    }),
    j('job_abstracts', 'Lease Abstracts: Yardi ↔ Excel', 'Legal lease abstracts against the system of record.', {
      sourceAId: 'ds_excel', sourceBId: 'ds_yardi', entity: 'leases', keyFields: ['lease_id'], schedule: 'weekly',
      mappings: mapAll(['lease_id', 'start_date', 'end_date', 'monthly_rent']),
    }),
  ];
}

/** Simulates 60 days of scheduled runs showing a steadily improving data-quality story. */
function seedHistory() {
  const HISTORY_DAYS = 60;
  const latestExec = new Map<string, RuleExecution>();
  for (const rule of db.rules.filter((x) => x.enabled)) {
    latestExec.set(rule.id, executeRule(rule, datasetRows(rule.dataSourceId, rule.entity), SYSTEM_ACTOR.name, daysAgo(0, 6, 30)));
  }
  const latestRun = new Map<string, ReconciliationRun>();
  for (const job of db.jobs) {
    latestRun.set(job.id, runJob(job, datasetRows(job.sourceAId, job.entity), datasetRows(job.sourceBId, job.entity), daysAgo(0, 7, 0)));
  }

  for (let day = HISTORY_DAYS; day >= 1; day--) {
    const decay = 1 + (day / HISTORY_DAYS) * 1.6;
    for (const [ruleId, cur] of latestExec) {
      const failed = cur.failedRecords === 0 ? (rnd() > 0.9 ? Math.round(rnd() * 3) : 0) : Math.max(0, Math.round(jitter(cur.failedRecords * decay, 0.5)));
      db.executions.push({
        ...cur,
        id: newId('exe'),
        ruleId,
        recordsScanned: Math.round(jitter(cur.recordsScanned, 0.04)),
        failedRecords: failed,
        status: failed > 0 ? 'failed' : 'passed',
        durationMs: Math.round(jitter(cur.durationMs + 40, 0.6)),
        executedAt: daysAgo(day, 6, 30 + Math.floor(rnd() * 20)).toISOString(),
        samples: [],
      });
    }
    for (const job of db.jobs) {
      if (job.schedule === 'weekly' && day % 7 !== 0) continue;
      const cur = latestRun.get(job.id)!.summary;
      const scale = (n: number) => Math.max(0, Math.round(jitter(n * decay, 0.5)));
      const missing = scale(cur.missing);
      const mismatched = scale(cur.mismatched);
      const unique = cur.matched + cur.missing + cur.mismatched;
      const matched = Math.max(0, unique - missing - mismatched);
      db.runs.push({
        id: newId('run'), jobId: job.id, status: 'completed', discrepancies: [],
        startedAt: daysAgo(day, 7, Math.floor(rnd() * 30)).toISOString(),
        durationMs: Math.round(jitter(latestRun.get(job.id)!.durationMs + 120, 0.5)),
        summary: {
          ...cur, matched, missing, mismatched, extra: scale(cur.extra), duplicates: scale(cur.duplicates),
          matchRate: unique ? Math.round((matched / unique) * 1000) / 10 : 0,
        },
      });
    }
  }

  // Today's real runs + issue generation spread across the last 3 weeks for a realistic backlog
  const issueDay = () => Math.floor(rnd() * 21);
  for (const exe of latestExec.values()) {
    db.executions.push(exe);
    const rule = db.rules.find((x) => x.id === exe.ruleId)!;
    Object.assign(rule, { lastRunAt: exe.executedAt, lastStatus: exe.status, lastFailedCount: exe.failedRecords });
    issuesFromExecution(exe, daysAgo(issueDay(), 7, 5).toISOString());
  }
  for (const job of db.jobs) {
    const run = latestRun.get(job.id)!;
    db.runs.push(run);
    Object.assign(job, { lastRunAt: run.startedAt, lastSummary: run.summary });
    issuesFromRun(run, job, daysAgo(issueDay(), 7, 20).toISOString());
  }
}

/** Moves part of the backlog through the workflow to produce a believable audit trail. */
function seedIssueWorkflow() {
  const assignees = db.users.filter((u) => u.role === 'data_steward' || u.role === 'analyst');
  const admin = db.users[0];
  const sorted = [...db.issues].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  sorted.forEach((issue, i) => {
    const roll = rnd();
    const created = new Date(issue.createdAt).getTime();
    const step = (h: number) => new Date(Math.min(Date.now() - 60_000, created + h * 3_600_000)).toISOString();
    if (roll < 0.75) {
      const user = assignees[i % assignees.length];
      issue.assigneeId = user.id;
      issue.updatedAt = step(2);
      recordAudit('issue', issue.id, 'assigned', admin, `Assigned to ${user.name}`, issue.updatedAt);
    }
    if (roll < 0.55 && issue.assigneeId) {
      issue.status = 'in_progress';
      issue.updatedAt = step(5);
      const user = db.users.find((u) => u.id === issue.assigneeId)!;
      recordAudit('issue', issue.id, 'status_changed', user, 'Status changed from Open to In Progress', issue.updatedAt);
    }
    if (roll < 0.3 && issue.assigneeId) {
      const user = db.users.find((u) => u.id === issue.assigneeId)!;
      issue.status = 'resolved';
      issue.resolution = issue.origin === 'reconciliation'
        ? 'Corrected the downstream record in SAP RE-FX and re-ran the reconciliation job.'
        : 'Source record corrected by the data owner; verified on next validation run.';
      issue.resolvedAt = step(26);
      issue.updatedAt = issue.resolvedAt;
      recordAudit('issue', issue.id, 'resolved', user, issue.resolution, issue.resolvedAt);
    }
  });
}

function seedPlatformAudit() {
  const [admin, sophia, marcus, priya] = db.users;
  recordAudit('data_source', 'ds_legacy', 'connection_failed', SYSTEM_ACTOR, 'Connection test failed: login timeout expired (legacy-dw.realtyco.internal:1433)', daysAgo(1, 8).toISOString());
  recordAudit('data_source', 'ds_excel', 'file_uploaded', priya, 'Uploaded Lease_Abstracts_Q4_2026.xlsx (202 rows)', daysAgo(4, 15).toISOString());
  recordAudit('rule', 'rul_lease_dates', 'updated', sophia, 'Updated custom SQL for lease date validation', daysAgo(3, 11, 20).toISOString());
  recordAudit('job', 'job_spaces', 'updated', marcus, 'Changed area_sqft tolerance to 5 sq ft', daysAgo(2, 16, 5).toISOString());
  recordAudit('rule', 'rul_phone_fmt', 'disabled', admin, 'Rule disabled pending international number support', daysAgo(5, 10).toISOString());
  recordAudit('settings', 'settings', 'updated', admin, 'Quality threshold set to 95%', daysAgo(6, 9, 45).toISOString());
  for (const job of db.jobs) {
    recordAudit('job', job.id, 'run_completed', SYSTEM_ACTOR, `Scheduled run completed — ${job.lastSummary?.matchRate ?? 0}% match rate`, job.lastRunAt);
  }
  recordAudit('rule', 'all', 'batch_executed', SYSTEM_ACTOR, `Nightly validation batch executed (${db.rules.filter((r) => r.enabled).length} rules)`, daysAgo(0, 6, 31).toISOString());
}

let seeded = false;
export function seedDatabase() {
  if (seeded) return;
  seedUsers();
  seedDataSources();
  seedRules();
  seedJobs();
  seedHistory();
  seedIssueWorkflow();
  seedPlatformAudit();
  seeded = true;
}
