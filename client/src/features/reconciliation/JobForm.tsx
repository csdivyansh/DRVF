import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRight, KeyRound, Wand2 } from 'lucide-react';
import type { EntityName, FieldMapping, ReconciliationJob, ReconciliationJobInput } from '@drvf/shared';
import { api, errorMessage } from '@/lib/api';
import { ENTITY_META } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { queryKeys, useDataSources, useSourceFields } from '@/hooks/queries';
import { Button, Checkbox, Field, Input, Modal, Select, Spinner, Textarea } from '@/components/ui';

const empty: ReconciliationJobInput = { name: '', description: '', sourceAId: '', sourceBId: '', entity: 'properties', keyFields: [], mappings: [], schedule: 'manual' };

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Best-effort automatic mapping: exact, then normalized, then suffix/alias match. */
function autoMap(a: string[], b: string[], existing: FieldMapping[]): FieldMapping[] {
  const aliases: Record<string, string[]> = {
    propertyid: ['propertycode', 'propid'], name: ['propertyname'], totalareasqft: ['grossarea'], marketvalue: ['bookvalue'],
    state: ['region'], propertytype: ['usagetype'], yearbuilt: ['constryear'], acquisitiondate: ['acqdate'], manageremail: ['respemail'], address: ['street'],
  };
  return a.map((f) => {
    const prev = existing.find((m) => m.sourceField === f);
    if (prev && b.includes(prev.targetField)) return prev;
    const n = normalize(f);
    const target = b.find((x) => x === f) ?? b.find((x) => normalize(x) === n) ?? b.find((x) => aliases[n]?.includes(normalize(x)));
    return { sourceField: f, targetField: target ?? '', compare: Boolean(target), tolerance: undefined, caseInsensitive: false };
  });
}

export function JobForm({ open, onClose, job }: { open: boolean; onClose: () => void; job?: ReconciliationJob }) {
  const qc = useQueryClient();
  const { data: sources } = useDataSources();
  const [form, setForm] = useState<ReconciliationJobInput>(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(job ? { name: job.name, description: job.description, sourceAId: job.sourceAId, sourceBId: job.sourceBId, entity: job.entity, keyFields: [...job.keyFields], mappings: job.mappings.map((m) => ({ ...m })), schedule: job.schedule } : empty);
  }, [open, job]);

  const srcA = sources?.find((s) => s.id === form.sourceAId);
  const srcB = sources?.find((s) => s.id === form.sourceBId);
  const sharedEntities = useMemo(() => (srcA && srcB ? srcA.entities.filter((e) => srcB.entities.includes(e)) : srcA?.entities ?? []), [srcA, srcB]);

  const fieldsA = useSourceFields(form.sourceAId, form.entity);
  const fieldsB = useSourceFields(form.sourceBId, form.entity);

  // Initialise mappings when both field lists are available and nothing is mapped yet
  useEffect(() => {
    if (!fieldsA.data || !fieldsB.data) return;
    setForm((f) => {
      const stale = f.mappings.some((m) => !fieldsA.data!.includes(m.sourceField));
      if (f.mappings.length && !stale) return f;
      const mappings = autoMap(fieldsA.data!, fieldsB.data!, []);
      const key = fieldsA.data!.find((x) => /_id$/.test(x)) ?? fieldsA.data![0];
      return { ...f, mappings, keyFields: key ? [key] : [] };
    });
  }, [fieldsA.data, fieldsB.data]);

  const set = <K extends keyof ReconciliationJobInput>(k: K, v: ReconciliationJobInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };

  const updateMapping = (i: number, patch: Partial<FieldMapping>) =>
    setForm((f) => ({ ...f, mappings: f.mappings.map((m, idx) => (idx === i ? { ...m, ...patch } : m)) }));

  const toggleKey = (field: string) =>
    setForm((f) => ({ ...f, keyFields: f.keyFields.includes(field) ? f.keyFields.filter((k) => k !== field) : [...f.keyFields, field] }));

  const validate = () => {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 3) e.name = 'Name must be at least 3 characters';
    if (!form.sourceAId) e.sourceAId = 'Select Source A';
    if (!form.sourceBId) e.sourceBId = 'Select Source B';
    if (form.sourceAId && form.sourceAId === form.sourceBId) e.sourceBId = 'Source B must differ from Source A';
    if (!form.keyFields.length) e.mappings = 'Select at least one key field';
    else if (form.keyFields.some((k) => !form.mappings.find((m) => m.sourceField === k)?.targetField)) e.mappings = 'Every key field must be mapped to a Source B column';
    setErrors(e);
    return !Object.keys(e).length;
  };

  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, mappings: form.mappings.filter((m) => m.targetField) };
      return job ? api.put<ReconciliationJob>(`/reconciliation/jobs/${job.id}`, body) : api.post<ReconciliationJob>('/reconciliation/jobs', body);
    },
    onSuccess: (j) => {
      qc.invalidateQueries({ queryKey: queryKeys.jobs });
      qc.invalidateQueries({ queryKey: queryKeys.job(j.id) });
      toast.success(job ? 'Job updated' : `Job "${j.name}" created — run it to see results`);
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const sourceOptions = (sources ?? []).filter((s) => s.entities.length).map((s) => ({ value: s.id, label: s.name }));
  const mappedCount = form.mappings.filter((m) => m.targetField).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={job ? 'Edit reconciliation job' : 'New reconciliation job'}
      description="Compare an entity between two sources using key-based matching and field-level mapping."
      footer={
        <>
          <span className="mr-auto self-center text-xs text-fg-muted">{mappedCount} of {form.mappings.length} fields mapped · {form.mappings.filter((m) => m.compare && m.targetField).length} compared</span>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={save.isPending} onClick={() => validate() && save.mutate()}>{job ? 'Save job' : 'Create job'}</Button>
        </>
      }
    >
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Job name" required error={errors.name} className="md:col-span-2">
            <Input value={form.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Property Master: Yardi ↔ SAP" />
          </Field>
          <Field label="Schedule">
            <Select value={form.schedule} onChange={(e) => set('schedule', e.target.value as ReconciliationJobInput['schedule'])} options={[{ value: 'manual', label: 'Manual' }, { value: 'hourly', label: 'Hourly' }, { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }]} />
          </Field>
          <Field label="Description" className="md:col-span-3">
            <Textarea rows={2} className="min-h-0" value={form.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
        </div>

        <div className="grid items-end gap-4 md:grid-cols-[1fr_auto_1fr_1fr]">
          <Field label="Source A (reference)" required error={errors.sourceAId}>
            <Select value={form.sourceAId} invalid={!!errors.sourceAId} placeholder="Select…" options={sourceOptions} onChange={(e) => setForm((f) => ({ ...f, sourceAId: e.target.value, mappings: [], keyFields: [] }))} />
          </Field>
          <div className="hidden pb-2.5 md:block"><ArrowRight className="size-5 text-fg-subtle" /></div>
          <Field label="Source B (target)" required error={errors.sourceBId}>
            <Select value={form.sourceBId} invalid={!!errors.sourceBId} placeholder="Select…" options={sourceOptions} onChange={(e) => setForm((f) => ({ ...f, sourceBId: e.target.value, mappings: [], keyFields: [] }))} />
          </Field>
          <Field label="Entity" hint={srcA && srcB && !sharedEntities.length ? 'No shared entities' : undefined}>
            <Select value={form.entity} onChange={(e) => setForm((f) => ({ ...f, entity: e.target.value as EntityName, mappings: [], keyFields: [] }))} options={sharedEntities.map((k) => ({ value: k, label: ENTITY_META[k].label }))} />
          </Field>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border">
          <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-2/70 px-4 py-3">
            <div>
              <div className="text-sm font-semibold">Field mapping</div>
              <div className="text-xs text-fg-muted">Mark key columns (<KeyRound className="inline size-3" />) for matching; enable compare for value checks.</div>
            </div>
            <Button size="sm" variant="soft" icon={<Wand2 className="size-3.5" />} disabled={!fieldsA.data || !fieldsB.data} onClick={() => setForm((f) => ({ ...f, mappings: autoMap(fieldsA.data!, fieldsB.data!, []) }))}>Auto-map</Button>
          </div>
          {errors.mappings && <div className="border-b border-border bg-danger-soft px-4 py-2 text-xs text-danger">{errors.mappings}</div>}
          {!form.sourceAId || !form.sourceBId ? (
            <div className="px-4 py-10 text-center text-sm text-fg-muted">Select both sources to configure the mapping.</div>
          ) : fieldsA.isLoading || fieldsB.isLoading ? <Spinner className="py-10" label="Reading schemas…" /> : (
            <div className="max-h-[42vh] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-surface text-left text-[11px] tracking-wider text-fg-subtle uppercase">
                  <tr className="border-b border-border">
                    <th className="px-4 py-2.5">Key</th><th className="px-2 py-2.5">Source A field</th><th className="px-2 py-2.5" /><th className="px-2 py-2.5">Source B field</th>
                    <th className="px-2 py-2.5">Compare</th><th className="px-2 py-2.5">Tolerance</th><th className="px-4 py-2.5">Ignore case</th>
                  </tr>
                </thead>
                <tbody>
                  {form.mappings.map((m, i) => {
                    const isKey = form.keyFields.includes(m.sourceField);
                    return (
                      <tr key={m.sourceField} className={cn('border-b border-border/60 last:border-0', isKey && 'bg-primary-soft/50')}>
                        <td className="px-4 py-2">
                          <button type="button" onClick={() => toggleKey(m.sourceField)} title="Use as match key" className={cn('grid size-7 cursor-pointer place-items-center rounded-lg border', isKey ? 'border-primary bg-primary text-primary-fg' : 'border-border text-fg-subtle hover:border-border-strong')}>
                            <KeyRound className="size-3.5" />
                          </button>
                        </td>
                        <td className="px-2 py-2 font-mono text-xs">{m.sourceField}</td>
                        <td className="px-2 py-2"><ArrowRight className="size-3.5 text-fg-subtle" /></td>
                        <td className="min-w-44 px-2 py-2">
                          <Select className="h-8 font-mono text-xs" value={m.targetField} placeholder="— not mapped —" options={(fieldsB.data ?? []).map((f) => ({ value: f, label: f }))} onChange={(e) => updateMapping(i, { targetField: e.target.value, compare: Boolean(e.target.value) })} />
                        </td>
                        <td className="px-2 py-2"><Checkbox checked={m.compare && !isKey} disabled={!m.targetField || isKey} onChange={(v) => updateMapping(i, { compare: v })} /></td>
                        <td className="px-2 py-2">
                          <Input className="h-8 w-24 text-xs" type="number" min={0} step="any" placeholder="0" disabled={!m.compare || isKey} value={m.tolerance ?? ''} onChange={(e) => updateMapping(i, { tolerance: e.target.value === '' ? undefined : Number(e.target.value) })} />
                        </td>
                        <td className="px-4 py-2"><Checkbox checked={!!m.caseInsensitive} disabled={!m.compare || isKey} onChange={(v) => updateMapping(i, { caseInsensitive: v })} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
