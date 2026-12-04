import type { TooltipProps } from 'recharts';

/** Shared themed tooltip for all Recharts visualisations. */
export function ChartTooltip({ active, payload, label, valueSuffix = '', labelFormatter }: TooltipProps<number, string> & { valueSuffix?: string; labelFormatter?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass min-w-40 rounded-xl border border-border px-3 py-2.5 text-xs shadow-lift">
      {label !== undefined && <div className="mb-1.5 font-semibold text-fg">{labelFormatter ? labelFormatter(String(label)) : label}</div>}
      <div className="space-y-1">
        {payload.map((p) => (
          <div key={p.dataKey as string} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-fg-muted">
              <span className="size-2 rounded-full" style={{ background: p.color }} />
              {p.name}
            </span>
            <span className="font-semibold text-fg tabular-nums">
              {typeof p.value === 'number' ? p.value.toLocaleString() : p.value}
              {valueSuffix}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const axisProps = {
  stroke: 'var(--fg-subtle)',
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const;
