import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, FileUp, PlugZap, UploadCloud, XCircle } from 'lucide-react';
import type { ConnectionTestResult, DataSource, DataSourceInput, DataSourceType, EntityName } from '@drvf/shared';
import { api, errorMessage } from '@/lib/api';
import { ENTITY_META, SOURCE_META } from '@/lib/constants';
import { parseSpreadsheet } from '@/lib/export';
import { cn, fmtBytes } from '@/lib/utils';
import { queryKeys } from '@/hooks/queries';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';

interface Props {
  open: boolean;
  onClose: () => void;
  source?: DataSource;
}

type FormState = DataSourceInput & { uploadEntity: EntityName };

const blank = (type: DataSourceType = 'postgresql'): FormState => ({
  name: '', type, description: '', host: '', port: SOURCE_META[type].defaultPort, database: '', username: '', password: '', schema: '', uploadEntity: 'properties',
});

const isFile = (t: DataSourceType) => t === 'csv' || t === 'excel';

export function DataSourceForm({ open, onClose, source }: Props) {
  const qc = useQueryClient();
  const [form, setForm] = useState<FormState>(blank());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<Record<string, unknown>[] | null>(null);
  const [parsing, setParsing] = useState(false);
  const [test, setTest] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(source ? { ...blank(source.type), ...source, password: '', uploadEntity: source.entities[0] ?? 'properties' } : blank());
    setErrors({});
    setFile(null);
    setParsedRows(null);
    setTest(null);
  }, [open, source]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
    setTest(null);
  };

  const pickType = (t: DataSourceType) => setForm((f) => ({ ...f, type: t, port: SOURCE_META[t].defaultPort ?? f.port }));

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const ok = form.type === 'csv' ? /\.csv$/i.test(f.name) : /\.xlsx$/i.test(f.name);
    if (!ok) return toast.error(`Please choose a ${form.type === 'csv' ? '.csv' : '.xlsx'} file`);
    setFile(f);
    setParsing(true);
    try {
      const rows = await parseSpreadsheet(f);
      if (!rows.length) throw new Error('No data rows found — the first row must contain column headers');
      setParsedRows(rows);
      setForm((s) => ({ ...s, fileName: f.name, fileSize: f.size }));
    } catch (err) {
      setFile(null);
      setParsedRows(null);
      toast.error(errorMessage(err));
    } finally {
      setParsing(false);
    }
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 3) e.name = 'Name must be at least 3 characters';
    if (!isFile(form.type)) {
      if (!form.host?.trim()) e.host = 'Host is required';
      if (!form.database?.trim()) e.database = 'Database is required';
      if (form.port && (form.port < 1 || form.port > 65535)) e.port = 'Port must be 1–65535';
    } else if (!source && !parsedRows) e.file = 'Upload a file to continue';
    setErrors(e);
    return !Object.keys(e).length;
  };

  const testMutation = useMutation({
    mutationFn: () => (source && !isDirty() ? api.post<ConnectionTestResult>(`/data-sources/${source.id}/test`) : api.post<ConnectionTestResult>('/data-sources/test', form)),
    onSuccess: (r) => {
      setTest(r);
      if (source) qc.invalidateQueries({ queryKey: queryKeys.dataSources });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const isDirty = () => !!source && (['host', 'port', 'database', 'username'] as const).some((k) => form[k] !== source[k]);

  const save = useMutation({
    mutationFn: async () => {
      const { uploadEntity, ...payload } = form;
      const body = { ...payload, port: payload.port ? Number(payload.port) : undefined, entities: isFile(form.type) ? source?.entities ?? [] : source?.entities ?? (Object.keys(ENTITY_META) as EntityName[]) };
      const saved = source ? await api.put<DataSource>(`/data-sources/${source.id}`, body) : await api.post<DataSource>('/data-sources', body);
      if (isFile(form.type) && parsedRows && file) {
        return api.post<DataSource>(`/data-sources/${saved.id}/upload`, { entity: uploadEntity, fileName: file.name, fileSize: file.size, rows: parsedRows });
      }
      return saved;
    },
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: queryKeys.dataSources });
      qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      toast.success(source ? `Updated "${s.name}"` : `Created "${s.name}"`);
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const types = Object.keys(SOURCE_META) as DataSourceType[];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={source ? 'Edit data source' : 'Connect a data source'}
      description="Register a database connection or upload a flat file to validate and reconcile."
      footer={
        <>
          {!isFile(form.type) && (
            <Button variant="secondary" className="mr-auto" icon={<PlugZap className="size-4" />} loading={testMutation.isPending} onClick={() => testMutation.mutate()}>
              Test connection
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={save.isPending} onClick={() => validate() && save.mutate()}>{source ? 'Save changes' : 'Create source'}</Button>
        </>
      }
    >
      <div className="space-y-6">
        <div>
          <div className="mb-2 text-[13px] font-medium">Source type</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {types.map((t) => {
              const m = SOURCE_META[t];
              const active = form.type === t;
              return (
                <button
                  key={t}
                  type="button"
                  disabled={!!source}
                  onClick={() => pickType(t)}
                  className={cn(
                    'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border p-3 text-xs font-medium transition-all disabled:cursor-not-allowed',
                    active ? 'border-primary bg-primary-soft text-primary ring-4 ring-primary/10' : 'border-border hover:border-border-strong disabled:opacity-40',
                  )}
                >
                  <span className={cn('grid size-9 place-items-center rounded-xl bg-gradient-to-br text-white', m.gradient)}><m.icon className="size-4" /></span>
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Display name" required error={errors.name} className="sm:col-span-2">
            <Input value={form.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Yardi Voyager — Portfolio Master" />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Textarea rows={2} className="min-h-0" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="What does this source contain and who owns it?" />
          </Field>

          {!isFile(form.type) ? (
            <>
              <Field label="Host" required error={errors.host}>
                <Input value={form.host} invalid={!!errors.host} onChange={(e) => set('host', e.target.value)} placeholder="db.company.internal" />
              </Field>
              <Field label="Port" error={errors.port}>
                <Input type="number" value={form.port ?? ''} onChange={(e) => set('port', e.target.value ? Number(e.target.value) : undefined)} />
              </Field>
              <Field label="Database" required error={errors.database}>
                <Input value={form.database} invalid={!!errors.database} onChange={(e) => set('database', e.target.value)} placeholder="portfolio" />
              </Field>
              <Field label="Schema">
                <Input value={form.schema} onChange={(e) => set('schema', e.target.value)} placeholder={form.type === 'sqlserver' ? 'dbo' : 'public'} />
              </Field>
              <Field label="Username">
                <Input value={form.username} onChange={(e) => set('username', e.target.value)} autoComplete="off" />
              </Field>
              <Field label="Password" hint={source ? 'Leave blank to keep the stored secret' : 'Stored encrypted at rest'}>
                <Input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" />
              </Field>
            </>
          ) : (
            <>
              <Field label="Maps to entity" hint="Which real estate entity the file rows represent">
                <Select value={form.uploadEntity} onChange={(e) => set('uploadEntity', e.target.value as EntityName)} options={(Object.keys(ENTITY_META) as EntityName[]).map((k) => ({ value: k, label: ENTITY_META[k].label }))} />
              </Field>
              <div className="hidden sm:block" />
              <Field label={form.type === 'csv' ? 'CSV file' : 'Excel workbook (.xlsx)'} error={errors.file} className="sm:col-span-2">
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); void onFile(e.dataTransfer.files[0]); }}
                  className={cn(
                    'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition-colors hover:border-primary hover:bg-primary-soft/40',
                    errors.file ? 'border-danger' : 'border-border-strong',
                  )}
                >
                  <input type="file" className="hidden" accept={form.type === 'csv' ? '.csv' : '.xlsx'} onChange={(e) => void onFile(e.target.files?.[0])} />
                  {file || form.fileName ? <FileUp className="size-8 text-primary" /> : <UploadCloud className="size-8 text-fg-subtle" />}
                  <div className="text-sm font-medium">
                    {parsing ? 'Parsing file…' : file ? file.name : form.fileName ? `Current: ${form.fileName}` : 'Drop a file here or click to browse'}
                  </div>
                  <div className="text-xs text-fg-subtle">
                    {parsedRows ? `${parsedRows.length.toLocaleString()} rows · ${Object.keys(parsedRows[0] ?? {}).length} columns · ${fmtBytes(file?.size)}` : 'First row must contain column headers'}
                  </div>
                </label>
              </Field>
            </>
          )}
        </div>

        {test && (
          <div className={cn('animate-fade-in flex items-start gap-3 rounded-2xl border p-4', test.success ? 'border-success/25 bg-success-soft' : 'border-danger/25 bg-danger-soft')}>
            {test.success ? <CheckCircle2 className="mt-0.5 size-5 text-success" /> : <XCircle className="mt-0.5 size-5 text-danger" />}
            <div className="text-sm">
              <div className={cn('font-semibold', test.success ? 'text-success' : 'text-danger')}>{test.success ? 'Connection successful' : 'Connection failed'}</div>
              <div className="mt-0.5 text-fg-muted">{test.message}</div>
              <div className="mt-1 text-xs text-fg-subtle">{test.serverVersion ? `${test.serverVersion} · ` : ''}{test.latencyMs} ms</div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
