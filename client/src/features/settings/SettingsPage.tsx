import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bell, Building, Check, Gauge, Monitor, Moon, Palette, Save, Sun, Users } from 'lucide-react';
import type { AppSettings } from '@drvf/shared';
import { api } from '@/lib/api';
import { ROLE_LABEL } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { queryKeys, useUsers } from '@/hooks/queries';
import { useTheme } from '@/hooks/useTheme';
import { useAuth } from '@/features/auth/AuthContext';
import { Avatar, Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, PageHeader, Select, Skeleton, Switch } from '@/components/ui';

const TIMEZONES = ['Asia/Kolkata', 'UTC', 'Europe/London', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Singapore'];

export default function SettingsPage() {
  const qc = useQueryClient();
  const { user, canWrite } = useAuth();
  const { theme, setTheme } = useTheme();
  const { data: users } = useUsers();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: queryKeys.settings, queryFn: () => api.get<AppSettings>('/settings') });
  const [form, setForm] = useState<AppSettings | null>(null);

  useEffect(() => { if (data) setForm(structuredClone(data)); }, [data]);

  const dirty = JSON.stringify(form) !== JSON.stringify(data);
  const isAdmin = user?.role === 'admin';

  const save = useMutation({
    mutationFn: (s: AppSettings) => api.put<AppSettings>('/settings', s),
    onSuccess: (s) => { qc.setQueryData(queryKeys.settings, s); toast.success('Settings saved'); },
  });

  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setNotif = (k: keyof AppSettings['notifications'], v: boolean) => setForm((f) => (f ? { ...f, notifications: { ...f.notifications, [k]: v } } : f));

  if (error) return <Card><ErrorState error={error} onRetry={() => refetch()} /></Card>;

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Configure organisation defaults, quality thresholds, notifications and appearance."
        actions={isAdmin && (
          <>
            {dirty && <Button variant="ghost" onClick={() => data && setForm(structuredClone(data))}>Discard</Button>}
            <Button icon={<Save className="size-4" />} disabled={!dirty || !form} loading={save.isPending} onClick={() => form && save.mutate(form)}>Save changes</Button>
          </>
        )}
      />
      {!isAdmin && <div className="mb-4 rounded-2xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-warning">Only administrators can change workspace settings. Appearance preferences apply to you only.</div>}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader icon={<Building className="size-4.5" />} title="Organisation" description="General workspace information" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              {isLoading || !form ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10" />) : (
                <>
                  <Field label="Organisation name" className="sm:col-span-2"><Input disabled={!isAdmin} value={form.organizationName} onChange={(e) => set('organizationName', e.target.value)} /></Field>
                  <Field label="Timezone"><Select disabled={!isAdmin} value={form.timezone} onChange={(e) => set('timezone', e.target.value)} options={TIMEZONES.map((t) => ({ value: t, label: t }))} /></Field>
                  <Field label="Date format"><Select disabled={!isAdmin} value={form.dateFormat} onChange={(e) => set('dateFormat', e.target.value)} options={['DD MMM YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY'].map((d) => ({ value: d, label: d }))} /></Field>
                </>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader icon={<Gauge className="size-4.5" />} title="Data quality policy" description="Thresholds used for scoring, reconciliation and retention" />
            <CardBody className="space-y-5">
              {isLoading || !form ? <Skeleton className="h-32" /> : (
                <>
                  <Field label={<>Quality score target — <b className="text-primary">{form.qualityThreshold}%</b></>} hint="Sources below this score are flagged on the dashboard.">
                    <input type="range" min={80} max={100} step={0.5} disabled={!isAdmin} value={form.qualityThreshold} onChange={(e) => set('qualityThreshold', Number(e.target.value))} className="w-full accent-[var(--primary)]" />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Default numeric tolerance" hint="Pre-filled for new reconciliation mappings"><Input type="number" min={0} step={0.1} disabled={!isAdmin} value={form.defaultTolerance} onChange={(e) => set('defaultTolerance', Number(e.target.value))} /></Field>
                    <Field label="Audit retention (days)"><Input type="number" min={30} max={3650} disabled={!isAdmin} value={form.retentionDays} onChange={(e) => set('retentionDays', Number(e.target.value))} /></Field>
                  </div>
                  <Switch disabled={!isAdmin} checked={form.autoCreateIssues} onChange={(v) => set('autoCreateIssues', v)} label="Auto-create exceptions" description="Raise issues automatically when rules fail or reconciliation finds discrepancies." />
                </>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader icon={<Bell className="size-4.5" />} title="Notifications" description="How the team is alerted about new exceptions" />
            <CardBody className="divide-y divide-border">
              {isLoading || !form ? <Skeleton className="h-32" /> : (
                ([
                  ['email', 'Email alerts', 'Send an email to assignees when issues are created or assigned.'],
                  ['slack', 'Slack integration', 'Post new critical issues to #data-quality.'],
                  ['criticalOnly', 'Critical only', 'Suppress alerts for medium and low severity issues.'],
                  ['dailyDigest', 'Daily digest', 'A morning summary of quality score and open exceptions.'],
                ] as const).map(([k, label, desc]) => (
                  <div key={k} className="py-3.5 first:pt-0 last:pb-0"><Switch disabled={!isAdmin} checked={form.notifications[k]} onChange={(v) => setNotif(k, v)} label={label} description={desc} /></div>
                ))
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader icon={<Palette className="size-4.5" />} title="Appearance" description="Personal theme preference" />
            <CardBody className="grid grid-cols-2 gap-3">
              {([['light', 'Light', Sun], ['dark', 'Dark', Moon]] as const).map(([t, label, Icon]) => (
                <button key={t} onClick={() => setTheme(t)} className={cn('cursor-pointer overflow-hidden rounded-2xl border-2 text-left transition-all', theme === t ? 'border-primary ring-4 ring-primary/10' : 'border-border hover:border-border-strong')}>
                  <div className={cn('h-20 p-2.5', t === 'light' ? 'bg-slate-100' : 'bg-slate-900')}>
                    <div className={cn('h-full rounded-lg p-2', t === 'light' ? 'bg-white' : 'bg-slate-800')}>
                      <div className={cn('h-1.5 w-10 rounded', t === 'light' ? 'bg-slate-300' : 'bg-slate-600')} />
                      <div className="mt-1.5 h-1.5 w-6 rounded bg-indigo-500" />
                      <div className={cn('mt-1.5 h-4 rounded', t === 'light' ? 'bg-slate-100' : 'bg-slate-700')} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 text-[13px] font-medium">
                    <span className="flex items-center gap-1.5"><Icon className="size-3.5" />{label}</span>
                    {theme === t && <Check className="size-4 text-primary" />}
                  </div>
                </button>
              ))}
              <button onClick={() => { localStorage.removeItem('drvf-theme'); setTheme(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }} className="col-span-2 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-border py-2 text-xs text-fg-muted hover:bg-surface-2">
                <Monitor className="size-3.5" /> Match system preference
              </button>
            </CardBody>
          </Card>

          {user && (
            <Card glass>
              <CardBody className="flex items-center gap-4">
                <Avatar name={user.name} color={user.avatarColor} size="lg" />
                <div className="min-w-0">
                  <div className="font-semibold">{user.name}</div>
                  <div className="truncate text-xs text-fg-muted">{user.email}</div>
                  <div className="mt-1.5 flex gap-1.5"><Badge tone="primary">{ROLE_LABEL[user.role]}</Badge>{!canWrite && <Badge tone="warning">Read-only</Badge>}</div>
                </div>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader icon={<Users className="size-4.5" />} title="Team" description={`${users?.length ?? 0} members`} />
            <CardBody className="space-y-3">
              {users?.map((u) => (
                <div key={u.id} className="flex items-center gap-3">
                  <Avatar name={u.name} color={u.avatarColor} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{u.name}</div>
                    <div className="truncate text-[11px] text-fg-subtle">{u.title}</div>
                  </div>
                  <Badge>{ROLE_LABEL[u.role]}</Badge>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
