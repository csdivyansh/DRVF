import { useQuery } from '@tanstack/react-query';
import type { DataSource, User } from '@drvf/shared';
import { api } from '@/lib/api';

export const queryKeys = {
  dashboard: ['dashboard'] as const,
  users: ['users'] as const,
  dataSources: ['data-sources'] as const,
  sourceFields: (id: string, entity: string) => ['data-sources', id, 'fields', entity] as const,
  sourcePreview: (id: string, entity: string) => ['data-sources', id, 'preview', entity] as const,
  rules: ['rules'] as const,
  executions: (ruleId?: string) => ['executions', ruleId ?? 'all'] as const,
  jobs: ['jobs'] as const,
  job: (id: string) => ['jobs', id] as const,
  latestRun: (id: string) => ['jobs', id, 'latest-run'] as const,
  jobRuns: (id: string) => ['jobs', id, 'runs'] as const,
  issues: (params: object) => ['issues', params] as const,
  issue: (id: string) => ['issue', id] as const,
  settings: ['settings'] as const,
  report: (kind: string, from?: string, to?: string) => ['report', kind, from, to] as const,
};

export const useUsers = () => useQuery({ queryKey: queryKeys.users, queryFn: () => api.get<User[]>('/users'), staleTime: 5 * 60_000 });

export const useDataSources = () => useQuery({ queryKey: queryKeys.dataSources, queryFn: () => api.get<DataSource[]>('/data-sources') });

export const useSourceFields = (sourceId?: string, entity?: string) =>
  useQuery({
    queryKey: queryKeys.sourceFields(sourceId ?? '', entity ?? ''),
    queryFn: () => api.get<string[]>(`/data-sources/${sourceId}/fields`, { entity }),
    enabled: Boolean(sourceId && entity),
    staleTime: 60_000,
  });
