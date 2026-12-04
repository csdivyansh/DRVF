import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
}

/** Segmented control style tabs. */
export function Tabs<T extends string>({ items, value, onChange, className, size = 'md' }: { items: TabItem<T>[]; value: T; onChange: (v: T) => void; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div role="tablist" className={cn('inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-surface-2/70 p-1', className)}>
      {items.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={cn(
              'inline-flex cursor-pointer items-center gap-2 rounded-lg font-medium whitespace-nowrap transition-all',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-[13px]',
              active ? 'bg-surface text-fg shadow-soft' : 'text-fg-muted hover:text-fg',
            )}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined && (
              <span className={cn('rounded-md px-1.5 text-[11px] tabular-nums', active ? 'bg-primary-soft text-primary' : 'bg-border/70 text-fg-muted')}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
