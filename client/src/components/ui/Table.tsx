import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './Button';

export function Table({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  );
}

export const THead = ({ children }: { children: ReactNode }) => (
  <thead className="border-b border-border bg-surface-2/70 text-left">{children}</thead>
);

export const Th = ({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) => (
  <th className={cn('px-4 py-3 text-[11px] font-semibold tracking-wider whitespace-nowrap text-fg-subtle uppercase first:pl-6 last:pr-6', className)} {...props} />
);

export const TRow = ({ className, onClick, ...props }: HTMLAttributes<HTMLTableRowElement>) => (
  <tr
    onClick={onClick}
    className={cn('border-b border-border/70 transition-colors last:border-0 hover:bg-surface-2/60', onClick && 'cursor-pointer', className)}
    {...props}
  />
);

export const Td = ({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) => (
  <td className={cn('px-4 py-3.5 align-middle text-fg first:pl-6 last:pr-6', className)} {...props} />
);

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-6 py-3.5 text-[13px] text-fg-muted sm:flex-row">
      <span>
        Showing <b className="text-fg">{from}–{to}</b> of <b className="text-fg">{total}</b>
      </span>
      <div className="flex items-center gap-1.5">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)} icon={<ChevronLeft className="size-4" />}>
          Prev
        </Button>
        <span className="px-2 tabular-nums">{page} / {pages}</span>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Next <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
