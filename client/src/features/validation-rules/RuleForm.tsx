import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { DataType, EntityName, RuleType, Severity, ValidationRule, ValidationRuleInput } from '@drvf/shared';
import { api, errorMessage } from '@/lib/api';
import { ENTITY_META, RULE_META, SEVERITY_META } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { queryKeys, useDataSources, useSourceFields } from '@/hooks/queries';
import { Button, Field, Input, Modal, Select, Switch, Textarea } from '@/components/ui';

const DATA_TYPES: DataType[] = ['string', 'integer', 'decimal', 'date', 'boolean', 'email'];

const empty = (): ValidationRuleInput => ({
  name: '', description: '', type: 'null_check', dataSourceId: '', entity: 'properties', field: '', severity: 'medium', config: {}, enabled: true,
});

const SQL_EXAMPLES: Partial<Record<EntityName, string>> = {
  leases: 'SELECT * FROM leases WHERE end_date < start_date',
  buildings: 'SELECT * FROM buildings WHERE rentable_area_sqft > gross_area_sqft',
  occupancy: 'SELECT * FROM occupancy WHERE occupancy_pct > 100 OR vacant_sqft < 0',
  spaces: 'SELECT * FROM spaces WHERE allocation_pct > 0 AND allocated_to IS NULL',
};

export function RuleForm({ open, onClose, rule }: { open: boolean; onClose: () => void; rule?: ValidationRule }) {
  const qc = useQueryClient();
  const { data: sources } = useDataSources();
  const [form, setForm] = useState<ValidationRuleInput>(empty());
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (rule) {
      const { name, description, type, dataSourceId, entity, field, severity, config, enabled } = rule;
      setForm({ name, description, type, dataSourceId, entity, field, severity, config: { ...config }, enabled });
    } else {
      const first = sources?.find((s) => s.entities.length);
      setForm({ ...empty(), dataSourceId: first?.id ?? '', entity: first?.entities[0] ?? 'properties' });
    }
  }, [open, rule, sources]);

  const source = sources?.find((s) => s.id === form.dataSourceId);
  const { data: fields, isLoading: fieldsLoading } = useSourceFields(form.dataSourceId, form.entity);

  const set = <K extends keyof ValidationRuleInput>(k: K, v: ValidationRuleInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  const setConfig = (patch: Partial<ValidationRuleInput['config']>) => {
    setForm((f) => ({ ...f, config: { ...f.config, ...patch } }));
    setErrors((e) => ({ ...e, config: '' }));
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 3) e.name = 'Name must be at least 3 characters';
    if (!form.dataSourceId) e.dataSourceId = 'Select a data source';
    if (!form.field) e.field = 'Select a field';
    const c = form.config;
    if (form.type === 'range_check') {
      if (c.min === undefined && c.max === undefined) e.config = 'Provide a minimum and/or maximum';
      else if (c.min !== undefined && c.max !== undefined && c.min > c.max) e.config = 'Minimum cannot exceed maximum';
    }
    if (form.type === 'regex') {
      if (!c.pattern) e.config = 'Pattern is required';
      else try { new RegExp(c.pattern); } catch { e.config = 'Invalid regular expression'; }
    }
    if (form.type === 'data_type_check' && !c.dataType) e.config = 'Choose an expected data type';
    if (form.type === 'custom_sql' && !/\bwhere\b/i.test(c.sql ?? '')) e.config = 'SQL must include a WHERE clause selecting invalid rows';
    setErrors(e);
    return !Object.keys(e).length;
  };

  const save = useMutation({
    mutationFn: () => (rule ? api.put<ValidationRule>(`/rules/${rule.id}`, form) : api.post<ValidationRule>('/rules', form)),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: queryKeys.rules });
      toast.success(rule ? `Rule "${r.name}" updated` : `Rule "${r.name}" created`);
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const changeType = (t: RuleType) => {
    setForm((f) => ({
      ...f,
      type: t,
      config: t === 'custom_sql' ? { sql: SQL_EXAMPLES[f.entity] ?? `SELECT * FROM ${f.entity} WHERE ${f.field || 'column'} IS NULL` } : t === 'data_type_check' ? { dataType: 'string' } : {},
    }));
    setErrors({});
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={rule ? 'Edit validation rule' : 'Create validation rule'}
      description="Rules run against a single entity of a data source. Failing records raise exceptions automatically."
      footer={
        <>
          <div className="mr-auto"><Switch checked={!!form.enabled} onChange={(v) => set('enabled', v)} label="Enabled" /></div>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={save.isPending} onClick={() => validate() && save.mutate()}>{rule ? 'Save rule' : 'Create rule'}</Button>
        </>
      }
    >
      <div className="space-y-6">
        <div>
          <div className="mb-2 text-[13px] font-medium">Rule type</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(Object.keys(RULE_META) as RuleType[]).map((t) => {
              const m = RULE_META[t];
              const active = form.type === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => changeType(t)}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-2xl border p-3 text-left transition-all',
                    active ? 'border-primary bg-primary-soft ring-4 ring-primary/10' : 'border-border hover:border-border-strong',
                  )}
                >
                  <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', active ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-fg-muted')}><m.icon className="size-4" /></span>
                  <span>
                    <span className={cn('block text-[13px] font-semibold', active && 'text-primary')}>{m.label}</span>
                    <span className="block text-[11px] leading-snug text-fg-muted">{m.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Rule name" required error={errors.name} className="sm:col-span-2">
            <Input value={form.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Lease end date after start date" />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Textarea rows={2} className="min-h-0" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Business context for data stewards" />
          </Field>
          <Field label="Data source" required error={errors.dataSourceId}>
            <Select
              value={form.dataSourceId}
              invalid={!!errors.dataSourceId}
              placeholder="Select…"
              onChange={(e) => {
                const s = sources?.find((x) => x.id === e.target.value);
                setForm((f) => ({ ...f, dataSourceId: e.target.value, entity: s?.entities.includes(f.entity) ? f.entity : s?.entities[0] ?? f.entity, field: '' }));
              }}
              options={(sources ?? []).filter((s) => s.entities.length).map((s) => ({ value: s.id, label: s.name }))}
            />
          </Field>
          <Field label="Entity">
            <Select value={form.entity} onChange={(e) => setForm((f) => ({ ...f, entity: e.target.value as EntityName, field: '' }))} options={(source?.entities ?? []).map((k) => ({ value: k, label: ENTITY_META[k].label }))} />
          </Field>
          <Field label={form.type === 'custom_sql' ? 'Primary field (for reporting)' : 'Field'} required error={errors.field}>
            <Select value={form.field} invalid={!!errors.field} placeholder={fieldsLoading ? 'Loading fields…' : 'Select field…'} onChange={(e) => set('field', e.target.value)} options={(fields ?? []).map((f) => ({ value: f, label: f }))} />
          </Field>
          <Field label="Severity">
            <Select value={form.severity} onChange={(e) => set('severity', e.target.value as Severity)} options={(Object.keys(SEVERITY_META) as Severity[]).map((s) => ({ value: s, label: SEVERITY_META[s].label }))} />
          </Field>
        </div>

        {form.type !== 'null_check' && (
          <div className="rounded-2xl border border-border bg-surface-2/60 p-4">
            <div className="mb-3 text-[13px] font-semibold">{RULE_META[form.type].label} configuration</div>
            {form.type === 'range_check' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Minimum"><Input type="number" value={form.config.min ?? ''} onChange={(e) => setConfig({ min: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
                <Field label="Maximum"><Input type="number" value={form.config.max ?? ''} onChange={(e) => setConfig({ max: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
              </div>
            )}
            {form.type === 'regex' && (
              <Field label="Regular expression" hint="JavaScript syntax. Null values are ignored (use a Null Check for those).">
                <Input className="font-mono" value={form.config.pattern ?? ''} onChange={(e) => setConfig({ pattern: e.target.value })} placeholder="^[A-Z]{3}-\d{4}$" />
              </Field>
            )}
            {form.type === 'data_type_check' && (
              <Field label="Expected data type">
                <Select value={form.config.dataType ?? 'string'} onChange={(e) => setConfig({ dataType: e.target.value as DataType })} options={DATA_TYPES.map((d) => ({ value: d, label: d }))} />
              </Field>
            )}
            {form.type === 'duplicate_check' && (
              <Field label="Additional key columns (optional)" hint="Combine with the selected field to form a composite uniqueness key.">
                <div className="flex flex-wrap gap-1.5">
                  {(fields ?? []).filter((f) => f !== form.field).map((f) => {
                    const on = form.config.compositeFields?.includes(f);
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setConfig({ compositeFields: on ? form.config.compositeFields?.filter((x) => x !== f) : [...(form.config.compositeFields ?? []), f] })}
                        className={cn('cursor-pointer rounded-lg border px-2 py-1 font-mono text-xs', on ? 'border-primary bg-primary-soft text-primary' : 'border-border hover:bg-surface')}
                      >
                        {f}
                      </button>
                    );
                  })}
                </div>
              </Field>
            )}
            {form.type === 'custom_sql' && (
              <Field label="Violation query" hint="Rows returned by the WHERE clause are reported as failures. Supports =, <>, <, <=, >, >=, IS [NOT] NULL, AND, OR.">
                <Textarea className="font-mono text-[13px]" rows={4} value={form.config.sql ?? ''} onChange={(e) => setConfig({ sql: e.target.value })} spellCheck={false} />
              </Field>
            )}
            {errors.config && <p className="mt-2 text-xs text-danger">{errors.config}</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
