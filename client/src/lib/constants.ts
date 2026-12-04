import type { DataSourceType, DiscrepancyType, EntityName, IssueStatus, RuleType, Severity } from '@drvf/shared';
import {
  Braces, Building2, CircleSlash, Copy, Database, FileSpreadsheet, FileText, Gauge, Hash, Home, KeyRound, Layers, Ruler,
  Server, Users, type LucideIcon,
} from 'lucide-react';

export const SEVERITY_META: Record<Severity, { label: string; tone: 'danger' | 'orange' | 'warning' | 'info'; color: string }> = {
  critical: { label: 'Critical', tone: 'danger', color: '#e11d48' },
  high: { label: 'High', tone: 'orange', color: '#f97316' },
  medium: { label: 'Medium', tone: 'warning', color: '#eab308' },
  low: { label: 'Low', tone: 'info', color: '#0ea5e9' },
};

export const STATUS_META: Record<IssueStatus, { label: string; tone: 'danger' | 'primary' | 'success' | 'neutral' }> = {
  open: { label: 'Open', tone: 'danger' },
  in_progress: { label: 'In Progress', tone: 'primary' },
  resolved: { label: 'Resolved', tone: 'success' },
  dismissed: { label: 'Dismissed', tone: 'neutral' },
};

export const SOURCE_META: Record<DataSourceType, { label: string; icon: LucideIcon; gradient: string; defaultPort?: number }> = {
  sqlserver: { label: 'SQL Server', icon: Server, gradient: 'from-rose-500 to-red-600', defaultPort: 1433 },
  postgresql: { label: 'PostgreSQL', icon: Database, gradient: 'from-sky-500 to-indigo-600', defaultPort: 5432 },
  mysql: { label: 'MySQL', icon: Database, gradient: 'from-amber-500 to-orange-600', defaultPort: 3306 },
  csv: { label: 'CSV Upload', icon: FileText, gradient: 'from-emerald-500 to-teal-600' },
  excel: { label: 'Excel Upload', icon: FileSpreadsheet, gradient: 'from-green-600 to-emerald-700' },
};

export const RULE_META: Record<RuleType, { label: string; icon: LucideIcon; description: string }> = {
  null_check: { label: 'Null Check', icon: CircleSlash, description: 'Flags empty or missing values' },
  duplicate_check: { label: 'Duplicate Check', icon: Copy, description: 'Detects repeated values or composite keys' },
  data_type_check: { label: 'Data Type Check', icon: Hash, description: 'Validates value types (int, date, email…)' },
  range_check: { label: 'Range Check', icon: Ruler, description: 'Enforces numeric min/max bounds' },
  regex: { label: 'Regex Validation', icon: Braces, description: 'Matches values against a pattern' },
  custom_sql: { label: 'Custom SQL', icon: KeyRound, description: 'Rows selected by a WHERE clause fail' },
};

export const ENTITY_META: Record<EntityName, { label: string; icon: LucideIcon }> = {
  properties: { label: 'Properties', icon: Home },
  buildings: { label: 'Buildings', icon: Building2 },
  tenants: { label: 'Tenants', icon: Users },
  leases: { label: 'Lease Agreements', icon: FileText },
  spaces: { label: 'Space Allocation', icon: Layers },
  occupancy: { label: 'Occupancy Data', icon: Gauge },
};

export const DISCREPANCY_META: Record<DiscrepancyType, { label: string; tone: 'danger' | 'warning' | 'info' | 'orange'; color: string; hint: string }> = {
  missing: { label: 'Missing', tone: 'danger', color: '#e11d48', hint: 'In Source A, absent from Source B' },
  extra: { label: 'Extra', tone: 'info', color: '#0ea5e9', hint: 'Only present in Source B' },
  mismatch: { label: 'Value Mismatch', tone: 'warning', color: '#eab308', hint: 'Matched key, different values' },
  duplicate: { label: 'Duplicate', tone: 'orange', color: '#f97316', hint: 'Key repeated within one source' },
};

export const ROLE_LABEL = { admin: 'Administrator', data_steward: 'Data Steward', analyst: 'Analyst', viewer: 'Viewer' } as const;
