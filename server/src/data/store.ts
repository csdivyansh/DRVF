import type {
  AppSettings, AuditEntry, DataSource, EntityName, ExceptionIssue, ReconciliationJob, ReconciliationRun,
  RuleExecution, User, ValidationRule,
} from '@drvf/shared';
import type { Dataset } from './realEstate.js';

export interface UserRecord extends User {
  passwordHash: string;
}

/**
 * In-memory persistence used by the demo API. Repository functions in /services
 * are the only consumers, so swapping to PostgreSQL (see /db/migrations) only
 * requires re-implementing those functions.
 */
export const db = {
  users: [] as UserRecord[],
  dataSources: [] as DataSource[],
  /** Raw record sets keyed by data source id. */
  datasets: new Map<string, Dataset>(),
  rules: [] as ValidationRule[],
  executions: [] as RuleExecution[],
  jobs: [] as ReconciliationJob[],
  runs: [] as ReconciliationRun[],
  issues: [] as ExceptionIssue[],
  audit: [] as AuditEntry[],
  settings: {
    organizationName: 'RealtyCo Global Properties',
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD MMM YYYY',
    qualityThreshold: 95,
    defaultTolerance: 0.5,
    retentionDays: 365,
    autoCreateIssues: true,
    notifications: { email: true, slack: false, criticalOnly: false, dailyDigest: true },
  } as AppSettings,
  issueSeq: 1000,
};

export const datasetRows = (sourceId: string, entity: EntityName) => db.datasets.get(sourceId)?.[entity];
