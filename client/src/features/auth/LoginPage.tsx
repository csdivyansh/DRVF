import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { useTheme } from '@/hooks/useTheme';
import { Button, Field, Input } from '@/components/ui';
import { Logo } from '@/components/layout/AppLayout';
import { useAuth } from './AuthContext';

const DEMO_ACCOUNTS = [
  { email: 'admin@drvf.io', role: 'Administrator' },
  { email: 'sophia.chen@drvf.io', role: 'Data Steward' },
  { email: 'elena.rossi@drvf.io', role: 'Viewer (read-only)' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('admin@drvf.io');
  const [password, setPassword] = useState('Demo@123');
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    setLoading(true);
    try {
      await login(email, password);
      navigate((location.state as { from?: string } | null)?.from ?? '/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <Button variant="secondary" size="icon" className="absolute top-5 right-5 z-10" onClick={toggle} aria-label="Toggle theme">
        {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </Button>

      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-950 p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -top-32 -left-32 size-[32rem] rounded-full bg-indigo-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-[28rem] rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:48px_48px]" />
        <div className="relative [&_.text-fg-subtle]:text-indigo-200"><Logo /></div>
        <div className="relative mt-auto max-w-lg">
          <h1 className="text-4xl leading-tight font-bold tracking-tight">
            Trust every record,<br />
            <span className="bg-gradient-to-r from-indigo-300 to-cyan-300 bg-clip-text text-transparent">across every system.</span>
          </h1>
          <p className="mt-4 text-indigo-100/80">
            Validate, reconcile and resolve data discrepancies between your property management, finance and facilities platforms — in one place.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-indigo-100/90">
            {['Rule-based validation across SQL Server, PostgreSQL, MySQL, CSV & Excel', 'Key-based reconciliation with tolerance-aware field mapping', 'Exception workflow with assignment, SLAs and full audit trail'].map((f) => (
              <li key={f} className="flex items-start gap-2.5"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-cyan-300" />{f}</li>
            ))}
          </ul>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[['28.8K', 'records / week'], ['94.2%', 'quality score'], ['7', 'recon jobs']].map(([v, l]) => (
              <div key={l} className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                <div className="text-2xl font-bold">{v}</div>
                <div className="text-xs text-indigo-200/80">{l}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative mt-10 text-xs text-indigo-200/60">© {new Date().getFullYear()} Data Reconciliation & Validation Framework</div>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="animate-fade-in w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h2 className="text-2xl font-bold tracking-tight">Welcome back</h2>
          <p className="mt-1.5 text-sm text-fg-muted">Sign in to your data quality workspace.</p>

          <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
            <Field label="Work email" htmlFor="email">
              <Input id="email" type="email" autoComplete="email" icon={<Mail />} value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
            <Field label="Password" htmlFor="password">
              <Input id="password" type="password" autoComplete="current-password" icon={<Lock />} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            {error && <div className="rounded-xl border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-sm text-danger">{error}</div>}
            <Button type="submit" size="lg" className="w-full" loading={loading}>
              Sign in <ArrowRight className="size-4" />
            </Button>
          </form>

          <div className="mt-8 rounded-2xl border border-border bg-surface/70 p-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold"><ShieldCheck className="size-4 text-primary" /> Demo accounts</div>
            <p className="mt-1 text-xs text-fg-muted">Password for all accounts: <code className="rounded bg-surface-2 px-1 font-mono">Demo@123</code></p>
            <div className="mt-3 space-y-1.5">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.email}
                  type="button"
                  onClick={() => { setEmail(a.email); setPassword('Demo@123'); }}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-surface-2"
                >
                  <span className="font-mono">{a.email}</span>
                  <span className="text-fg-subtle">{a.role}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
