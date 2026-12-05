import { cx } from "@/utils/cx";

/**
 * Pieces shared by every BoardUI chart card in the app (the dashboard's
 * cards and the assistant's generated charts), taken from BoardUI's Revenue
 * and Orders chart cards.
 */

export const AXIS_TICK_Y = { fontSize: 12, fill: "var(--color-text-tertiary)" };
export const AXIS_TICK_X = { fontSize: 13, fill: "var(--color-text-tertiary)" };

/** Change between two figures. For electricity, going up is bad, so increases read in rose. */
export function costDelta(current: number | null, previous: number | null) {
  if (current === null || previous === null || previous === 0) return null;
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
  if (pct === 0) return { label: "0%", color: "neutral" as const };
  return { label: `${pct > 0 ? "+" : ""}${pct}%`, color: pct > 0 ? ("rose" as const) : ("lime" as const) };
}

export function ActiveDot({ cx: x, cy: y }: { cx?: number; cy?: number }) {
  if (x === undefined || y === undefined) return null;
  return (
    <g>
      <circle cx={x} cy={y} r={7} fill="var(--color-chart-2-active)" opacity={0.25} />
      <circle cx={x} cy={y} r={4} fill="var(--color-chart-2-active)" stroke="var(--color-background-secondary-default)" strokeWidth={2} />
    </g>
  );
}

export function Legend({ items }: { items: { label: string; className: string; dashed?: boolean }[] }) {
  return (
    <dl className="flex shrink-0 flex-wrap items-center gap-4 text-body-2-medium text-text-secondary">
      {items.map((i) => (
        <div key={i.label} className="flex items-center gap-1.5">
          <span className={cx(i.dashed ? "h-0.5 w-3 rounded-full" : "size-2 rounded-full", i.className)} aria-hidden />
          <dt>{i.label}</dt>
        </div>
      ))}
    </dl>
  );
}

/**
 * Fills for parts of a whole, all in greens. Charges take the solid lime
 * ramp (largest first, deepest shade); taxes take a deeper green with a
 * diagonal hatch, so the two groups and their neighbours stay apart.
 */
export const CHARGE_TONES = ["bg-chart-lime-1", "bg-chart-lime-2", "bg-chart-lime-3", "bg-chart-lime-4", "bg-chart-lime-5"];
export const TAX_TONES = ["bg-chart-green-1 pattern-hatch", "bg-chart-green-2 pattern-hatch", "bg-chart-green-3 pattern-hatch"];
/** One list for a single group of parts: the solid limes, then the hatched greens. */
export const PART_TONES = [...CHARGE_TONES, ...TAX_TONES];
