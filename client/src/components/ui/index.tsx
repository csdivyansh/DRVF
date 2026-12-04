import type { IssueStatus, Severity } from '@drvf/shared';
import { SEVERITY_META, STATUS_META } from '@/lib/constants';
import { Badge } from './Badge';

export * from './Badge';
export * from './Button';
export * from './Card';
export * from './Display';
export * from './Feedback';
export * from './Form';
export * from './Overlay';
export * from './Table';
export * from './Tabs';

export const SeverityBadge = ({ severity }: { severity: Severity }) => (
  <Badge tone={SEVERITY_META[severity].tone} dot>{SEVERITY_META[severity].label}</Badge>
);

export const StatusBadge = ({ status }: { status: IssueStatus }) => (
  <Badge tone={STATUS_META[status].tone}>{STATUS_META[status].label}</Badge>
);
