/**
 * Entity definitions & API contracts shared by the API server and the web client.
 */

export type ID = string;
export type ISODate = string;

/* ------------------------------------------------------------------ Users */
export type UserRole = 'admin' | 'data_steward' | 'analyst' | 'viewer';

export interface User {
  id: ID;
  name: string;
  email: string;
  role: UserRole;
  title: string;
  avatarColor: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

/* ----------------------------------------------------------- Data sources */
export type DataSourceType = 'sqlserver' | 'postgresql' | 'mysql' | 'csv' | 'excel';
export type ConnectionStatus = 'connected' | 'disconnected' | 'error' | 'untested';

/** Logical real-estate entities that a data source may expose. */
export type EntityName =
  | 'properties'
  | 'buildings'
  | 'tenants'
  | 'leases'
  | 'spaces'
  | 'occupancy';

export interface DataSource {
  id: ID;
  name: string;
  type: DataSourceType;
  description: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  schema?: string;
  fileName?: string;
  fileSize?: number;
  status: ConnectionStatus;
  entities: EntityName[];
  recordCount: number;
  lastSyncedAt?: ISODate;
  lastTestedAt?: ISODate;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface DataSourceInput {
  name: string;
  type: DataSourceType;
  description?: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  schema?: string;
  fileName?: string;
  fileSize?: number;
  entities?: EntityName[];
}

export interface ConnectionTestResult {
  success: boolean;
  latencyMs: number;
  message: string;
  serverVersion?: string;
  testedAt: ISODate;
}

/* ------------------------------------------------------- Validation rules */
export type RuleType =
  | 'null_check'
  | 'duplicate_check'
  | 'data_type_check'
  | 'range_check'
  | 'regex'
  | 'custom_sql';

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type DataType = 'string' | 'integer' | 'decimal' | 'date' | 'boolean' | 'email';

export interface RuleConfig {
  min?: number;
  max?: number;
  pattern?: string;
  dataType?: DataType;
  sql?: string;
  /** Extra columns that together form a composite key for duplicate checks. */
  compositeFields?: string[];
}

export interface ValidationRule {
  id: ID;
  name: string;
  description: string;
  type: RuleType;
  dataSourceId: ID;
  entity: EntityName;
  field: string;
  config: RuleConfig;
  severity: Severity;
  enabled: boolean;
  createdBy: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  lastRunAt?: ISODate;
  lastStatus?: ExecutionStatus;
  lastFailedCount?: number;
}

export type ValidationRuleInput = Pick<
  ValidationRule,
  'name' | 'type' | 'dataSourceId' | 'entity' | 'field' | 'config' | 'severity'
> & { description?: string; enabled?: boolean };

export type ExecutionStatus = 'passed' | 'failed' | 'error';

export interface FailedRecordSample {
  recordKey: string;
  field: string;
  value: unknown;
  reason: string;
}

export interface RuleExecution {
  id: ID;
  ruleId: ID;
  ruleName: string;
  ruleType: RuleType;
  dataSourceId: ID;
  entity: EntityName;
  severity: Severity;
  status: ExecutionStatus;
  recordsScanned: number;
  failedRecords: number;
  durationMs: number;
  executedAt: ISODate;
  executedBy: string;
  samples: FailedRecordSample[];
  errorMessage?: string;
}

/* --------------------------------------------------------- Reconciliation */
export interface FieldMapping {
  sourceField: string;
  targetField: string;
  compare: boolean;
  /** Numeric tolerance (absolute) for value comparison. */
  tolerance?: number;
  caseInsensitive?: boolean;
}

export type JobStatus = 'draft' | 'running' | 'completed' | 'failed';
export type DiscrepancyType = 'missing' | 'extra' | 'mismatch' | 'duplicate';

export interface Discrepancy {
  id: ID;
  type: DiscrepancyType;
  key: string;
  field?: string;
  valueA?: unknown;
  valueB?: unknown;
  side?: 'A' | 'B';
  description: string;
}

export interface ReconciliationSummary {
  totalA: number;
  totalB: number;
  matched: number;
  missing: number;
  extra: number;
  mismatched: number;
  duplicates: number;
  matchRate: number;
  fieldBreakdown: { field: string; mismatches: number }[];
}

export interface ReconciliationRun {
  id: ID;
  jobId: ID;
  startedAt: ISODate;
  durationMs: number;
  status: JobStatus;
  summary: ReconciliationSummary;
  discrepancies: Discrepancy[];
}

export interface ReconciliationJob {
  id: ID;
  name: string;
  description: string;
  sourceAId: ID;
  sourceBId: ID;
  entity: EntityName;
  keyFields: string[];
  mappings: FieldMapping[];
  status: JobStatus;
  schedule: 'manual' | 'hourly' | 'daily' | 'weekly';
  createdBy: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  lastRunAt?: ISODate;
  lastSummary?: ReconciliationSummary;
}

export type ReconciliationJobInput = Pick<
  ReconciliationJob,
  'name' | 'sourceAId' | 'sourceBId' | 'entity' | 'keyFields' | 'mappings' | 'schedule'
> & { description?: string };

/* -------------------------------------------------------------- Exceptions */
export type IssueStatus = 'open' | 'in_progress' | 'resolved' | 'dismissed';
export type IssueOrigin = 'validation' | 'reconciliation';

export interface ExceptionIssue {
  id: ID;
  code: string;
  title: string;
  description: string;
  origin: IssueOrigin;
  severity: Severity;
  status: IssueStatus;
  entity: EntityName;
  recordKey: string;
  dataSourceId: ID;
  ruleId?: ID;
  jobId?: ID;
  assigneeId?: ID;
  resolution?: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  resolvedAt?: ISODate;
  dueAt?: ISODate;
}

export interface AuditEntry {
  id: ID;
  entityType: 'issue' | 'rule' | 'data_source' | 'job' | 'settings' | 'auth';
  entityId: ID;
  action: string;
  actorId: ID;
  actorName: string;
  details: string;
  timestamp: ISODate;
}

/* --------------------------------------------------------------- Dashboard */
export interface DashboardKpis {
  totalRecords: number;
  totalRecordsDelta: number;
  validationErrors: number;
  validationErrorsDelta: number;
  reconciliationIssues: number;
  reconciliationIssuesDelta: number;
  dataQualityScore: number;
  dataQualityScoreDelta: number;
}

export interface TrendPoint {
  date: string;
  critical: number;
  high: number;
  medium: number;
  low: number;
  total: number;
}

export interface SuccessRatePoint {
  date: string;
  successRate: number;
  matched: number;
  unmatched: number;
}

export interface DashboardData {
  kpis: DashboardKpis;
  errorTrend: TrendPoint[];
  successRate: SuccessRatePoint[];
  severityDistribution: { severity: Severity; count: number }[];
  issuesByEntity: { entity: EntityName; count: number }[];
  sourceHealth: { id: ID; name: string; type: DataSourceType; status: ConnectionStatus; quality: number }[];
  recentActivity: AuditEntry[];
}

/* ----------------------------------------------------------------- Reports */
export interface DateRange {
  from?: string;
  to?: string;
}

export interface ValidationReport {
  generatedAt: ISODate;
  range: DateRange;
  totals: { executions: number; passed: number; failed: number; recordsScanned: number; failedRecords: number; passRate: number };
  byRuleType: { type: RuleType; executions: number; failedRecords: number }[];
  rows: RuleExecution[];
}

export interface ReconciliationReport {
  generatedAt: ISODate;
  range: DateRange;
  totals: { runs: number; matched: number; missing: number; extra: number; mismatched: number; duplicates: number; avgMatchRate: number };
  rows: (ReconciliationRun & { jobName: string })[];
}

/* ---------------------------------------------------------------- Settings */
export interface AppSettings {
  organizationName: string;
  timezone: string;
  dateFormat: string;
  qualityThreshold: number;
  defaultTolerance: number;
  retentionDays: number;
  autoCreateIssues: boolean;
  notifications: {
    email: boolean;
    slack: boolean;
    criticalOnly: boolean;
    dailyDigest: boolean;
  };
}

/* ----------------------------------------------------------------- Generic */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiError {
  error: string;
  details?: unknown;
}

/** Field catalogue per entity, used by rule & mapping editors. */
export const ENTITY_FIELDS: Record<EntityName, string[]> = {
  properties: ['property_id', 'name', 'address', 'city', 'state', 'property_type', 'total_area_sqft', 'year_built', 'acquisition_date', 'market_value', 'manager_email'],
  buildings: ['building_id', 'property_id', 'name', 'floors', 'gross_area_sqft', 'rentable_area_sqft', 'year_built', 'energy_rating'],
  tenants: ['tenant_id', 'company_name', 'industry', 'contact_name', 'contact_email', 'phone', 'tax_id', 'credit_rating'],
  leases: ['lease_id', 'tenant_id', 'property_id', 'space_id', 'start_date', 'end_date', 'monthly_rent', 'currency', 'status', 'escalation_pct'],
  spaces: ['space_id', 'building_id', 'floor', 'unit_number', 'area_sqft', 'space_type', 'allocated_to', 'allocation_pct'],
  occupancy: ['record_id', 'building_id', 'snapshot_date', 'occupied_sqft', 'vacant_sqft', 'occupancy_pct', 'headcount'],
};

export const ENTITY_KEYS: Record<EntityName, string> = {
  properties: 'property_id',
  buildings: 'building_id',
  tenants: 'tenant_id',
  leases: 'lease_id',
  spaces: 'space_id',
  occupancy: 'record_id',
};
