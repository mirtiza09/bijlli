import { Chip } from "@/components/base/badges/chip";
import { cx } from "@/utils/cx";
import { PeerNote } from "./peer-note";

/**
 * Quiet KPI tiles in the same frame as the dashboard chart cards: a label,
 * the figure, a short caption, and a change chip when there is one. No icon
 * tiles, so the numbers carry the card.
 */

export type Kpi = {
  label: string;
  value: string;
  /** Short status or change, e.g. "+4.2%" or "3 days left". Hidden when empty or "—". */
  delta?: string | null;
  deltaColor?: "lime" | "rose" | "neutral";
  caption?: string;
  /** Longer explanation, shown as the card's tooltip. */
  hint?: string;
  /** Peer comparison line, shown when peer comparison is on. */
  peer?: string | null;
};

export function KpiGrid({ items, columns = 4, className }: { items: Kpi[]; columns?: 2 | 4; className?: string }) {
  return (
    <div className={cx("grid gap-4 sm:grid-cols-2", columns === 4 && "lg:grid-cols-4", className)}>
      {items.map((k) => (
        <section key={k.label} title={k.hint} className="flex min-w-0 flex-col gap-1 rounded-2xl bg-background-secondary-default p-4">
          <div className="flex min-h-6 items-center justify-between gap-2">
            <p className="truncate font-serif text-headline-medium text-text-secondary">{k.label}</p>
            {k.delta && k.delta !== "—" && (
              <Chip variant="bold" color={k.deltaColor ?? "neutral"} className="shrink-0 tabular-nums">
                {k.delta}
              </Chip>
            )}
          </div>
          <p className="truncate text-title-1-medium text-text-primary tabular-nums">{k.value}</p>
          {k.caption && <p className="truncate text-body-2-medium text-text-tertiary">{k.caption}</p>}
          {k.peer && <PeerNote className="mt-1">{k.peer}</PeerNote>}
        </section>
      ))}
    </div>
  );
}
