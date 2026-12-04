import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { cn, initials } from '@/lib/utils';
import { Card } from './Card';
import { Skeleton } from './Feedback';

export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="animate-fade-in mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        {eyebrow && <div className="mb-1.5 text-xs font-semibold tracking-wider text-primary uppercase">{eyebrow}</div>}
        <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const ACCENTS = {
  indigo: 'from-indigo-500 to-violet-500',
  rose: 'from-rose-500 to-pink-500',
  amber: 'from-amber-500 to-orange-500',
  emerald: 'from-emerald-500 to-teal-500',
  sky: 'from-sky-500 to-cyan-500',
} as const;

export interface KpiCardProps {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  accent?: keyof typeof ACCENTS;
  delta?: number;
  /** When true, a negative delta is good (e.g. error counts). */
  invertDelta?: boolean;
  deltaSuffix?: string;
  footnote?: ReactNode;
  loading?: boolean;
}

export function KpiCard({ label, value, icon, accent = 'indigo', delta, invertDelta, deltaSuffix = '%', footnote, loading }: KpiCardProps) {
  const good = delta === undefined ? true : invertDelta ? delta <= 0 : delta >= 0;
  return (
    <Card glass interactive className="group relative overflow-hidden p-5">
      <div className={cn('pointer-events-none absolute -top-10 -right-10 size-32 rounded-full bg-gradient-to-br opacity-[0.12] blur-2xl transition-opacity group-hover:opacity-25', ACCENTS[accent])} />
      <div className="flex items-start justify-between">
        <span className="text-[13px] font-medium text-fg-muted">{label}</span>
        <span className={cn('grid size-10 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg [&>svg]:size-5', ACCENTS[accent])}>{icon}</span>
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-32" />
      ) : (
        <div className="mt-2 text-[30px] leading-tight font-bold tracking-tight tabular-nums">{value}</div>
      )}
      <div className="mt-3 flex items-center gap-2 text-xs">
        {delta !== undefined && !loading && (
          <span className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold', good ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
            {delta >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {Math.abs(delta)}{deltaSuffix}
          </span>
        )}
        {footnote && <span className="text-fg-subtle">{footnote}</span>}
      </div>
    </Card>
  );
}

export function Avatar({ name, color, size = 'md', className }: { name: string; color?: string; size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }) {
  const sizes = { xs: 'size-6 text-[10px]', sm: 'size-7 text-[11px]', md: 'size-9 text-xs', lg: 'size-12 text-sm' };
  return (
    <span
      title={name}
      className={cn('inline-grid shrink-0 place-items-center rounded-full font-semibold text-white ring-2 ring-surface', sizes[size], className)}
      style={{ background: `linear-gradient(135deg, ${color ?? '#6366f1'}, color-mix(in srgb, ${color ?? '#6366f1'} 60%, #000))` }}
    >
      {initials(name)}
    </span>
  );
}

export function ProgressBar({ value, tone = 'primary', className }: { value: number; tone?: 'primary' | 'success' | 'warning' | 'danger'; className?: string }) {
  const color = { primary: 'bg-primary', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger' }[tone];
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-border/80', className)}>
      <div className={cn('h-full rounded-full transition-[width] duration-700', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function ScoreRing({ value, size = 120, stroke = 10, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = value >= 95 ? 'var(--success)' : value >= 85 ? 'var(--warning)' : 'var(--danger)';
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className="transition-[stroke-dashoffset] duration-1000"
        />
      </svg>
      <div className="absolute text-center">
        <div className="text-2xl font-bold tabular-nums">{value.toFixed(1)}<span className="text-sm text-fg-muted">%</span></div>
        {label && <div className="text-[11px] text-fg-subtle">{label}</div>}
      </div>
    </div>
  );
}
