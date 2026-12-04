import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'orange';

const TONES: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-fg-muted ring-border',
  primary: 'bg-primary-soft text-primary ring-primary/20',
  success: 'bg-success-soft text-success ring-success/20',
  warning: 'bg-warning-soft text-warning ring-warning/25',
  danger: 'bg-danger-soft text-danger ring-danger/20',
  info: 'bg-info-soft text-info ring-info/20',
  orange: 'bg-orange-500/10 text-orange-600 ring-orange-500/20 dark:text-orange-400',
};

const DOTS: Record<Tone, string> = {
  neutral: 'bg-fg-subtle', primary: 'bg-primary', success: 'bg-success', warning: 'bg-warning',
  danger: 'bg-danger', info: 'bg-info', orange: 'bg-orange-500',
};

export function Badge({ tone = 'neutral', dot, children, className, icon }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset', TONES[tone], className)}>
      {dot && <span className={cn('size-1.5 rounded-full', DOTS[tone])} />}
      {icon}
      {children}
    </span>
  );
}
