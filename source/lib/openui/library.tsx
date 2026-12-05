"use client";

import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { PART_TONES } from "@/components/app/charts/chart-parts";
import { formatValue, SeriesChartCard, type ChartSeries } from "@/components/app/charts/series-chart-card";
import { KpiGrid } from "@/components/app/dashboard/kpi";
import { Table as BoardTable, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { cx } from "@/utils/cx";

/**
 * The components the bill assistant may draw with OpenUI Lang. Each renders
 * a BoardUI piece the dashboard already uses: the Orders and Revenue chart
 * cards (SeriesChartCard), the stat cards (KpiGrid), the BoardUI Table, and
 * the cost breakdown's segmented bar, so a generated visual matches the
 * dashboard beside it.
 *
 * After changing this file, run `npm run openui:spec` to refresh
 * lib/openui/spec.json, which the server turns into the prompt.
 */

const Unit = z
  .enum(["PKR", "units", "kWh", "%", "none"])
  .describe('How values are written: "PKR" amounts, "units"/"kWh" energy, "%" percentages, "none" plain numbers');
const Summary = z
  .enum(["total", "latest"])
  .describe('Headline when nothing is hovered: the first series\' "total" (default for PKR, units, kWh) or its "latest" value (default for % and none)');

/* ------------------------------------------------------------------ data pieces (render nothing themselves) */

const Series = defineComponent({
  name: "Series",
  description:
    'One named series for BarChart or LineChart, one value per label. The first series is the highlighted lime one (e.g. "This year"); a second is the grey comparison (e.g. "Last year").',
  props: z.object({ name: z.string(), values: z.array(z.number().nullable()) }),
  component: () => null,
});

const Stat = defineComponent({
  name: "Stat",
  description: "A headline figure for StatRow.",
  props: z.object({
    label: z.string().describe('Sentence case, e.g. "Estimate"'),
    value: z.string().describe('Already formatted, e.g. "PKR 18,202" or "256 units"'),
    caption: z.string().optional().describe('One short line of context, e.g. "Based on September 2025"'),
    change: z.string().optional().describe('Optional change, e.g. "+9.5%"'),
  }),
  component: () => null,
});

const Segment = defineComponent({
  name: "Segment",
  description: "One part of a Breakdown.",
  props: z.object({ label: z.string(), value: z.number() }),
  component: () => null,
});

/** Props of child nodes (Series, Stat, Segment) the renderer hands a parent. */
function nodeProps<P>(raw: unknown): P[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((n) => (n && typeof n === "object" ? (n as { props?: P }).props : undefined)).filter((p): p is P => Boolean(p));
}

/* ------------------------------------------------------------------ blocks */

const StatRow = defineComponent({
  name: "StatRow",
  description: "Two to four headline figures as the dashboard's stat cards, two per row.",
  props: z.object({ stats: z.array(Stat.ref) }),
  component: ({ props }) => {
    const items = nodeProps<{
      label?: string;
      value?: string;
      caption?: string | null;
      change?: string | null;
    }>(props.stats)
      .filter((s) => s.label && s.value)
      .map((s) => {
        const change = s.change?.trim() || undefined;
        // Electricity going up is bad: increases read rose, decreases lime.
        const deltaColor = change?.startsWith("+") ? ("rose" as const) : change && /^[-−]/.test(change) ? ("lime" as const) : ("neutral" as const);
        return {
          label: s.label!,
          value: s.value!,
          caption: s.caption ?? undefined,
          delta: change,
          deltaColor,
        };
      });
    return items.length ? <KpiGrid items={items} columns={2} className="grid-cols-2" /> : null;
  },
});

type ChartArgs = {
  title?: string | null;
  labels?: string[] | null;
  series?: unknown;
  unit?: z.infer<typeof Unit> | null;
  summary?: z.infer<typeof Summary> | null;
};

function chartProps(props: ChartArgs) {
  const series: ChartSeries[] = nodeProps<{
    name?: string;
    values?: (number | null)[];
  }>(props.series)
    .filter((s) => s.name && Array.isArray(s.values))
    .slice(0, 2)
    .map((s) => ({ name: s.name!, values: s.values! }));
  return {
    title: props.title ?? "",
    labels: props.labels ?? [],
    series,
    unit: props.unit ?? undefined,
    summary: props.summary ?? undefined,
  };
}

// A fresh schema per chart: OpenUI keys components by their schema object.
const chartSchema = () =>
  z.object({
    title: z.string().describe('The card heading, e.g. "Units used over 12 months"'),
    labels: z.array(z.string()).describe('Short x-axis labels, e.g. "Sep 25"'),
    series: z.array(Series.ref).describe("One or two series"),
    unit: Unit.optional(),
    summary: Summary.optional(),
  });

const BarChart = defineComponent({
  name: "BarChart",
  description: "The dashboard's bar chart card: lime bars per label, beside grey bars for a comparison series. Best for monthly units or amounts.",
  props: chartSchema(),
  component: ({ props }) => {
    const p = chartProps(props);
    return p.series.length && p.labels.length ? <SeriesChartCard kind="bar" {...p} /> : null;
  },
});

const LineChart = defineComponent({
  name: "LineChart",
  description: "The dashboard's area chart card: a lime area over time, with an optional dashed grey comparison line. Best for trends.",
  props: chartSchema(),
  component: ({ props }) => {
    const p = chartProps(props);
    return p.series.length && p.labels.length ? <SeriesChartCard kind="area" {...p} /> : null;
  },
});

const Breakdown = defineComponent({
  name: "Breakdown",
  description: "How a total splits into parts (charges, taxes): the dashboard's segmented bar with a legend. Positive values only, largest first.",
  props: z.object({
    title: z.string().describe('The card heading, e.g. "Where the money goes"'),
    items: z.array(Segment.ref),
    unit: Unit.optional(),
  }),
  component: ({ props }) => {
    const items = nodeProps<{ label?: string; value?: number }>(props.items)
      .map((s) => ({
        label: String(s.label ?? ""),
        value: Number(s.value ?? 0),
      }))
      .filter((s) => s.label && s.value > 0);
    const total = items.reduce((t, s) => t + s.value, 0);
    if (!items.length || total <= 0) return null;
    const unit = props.unit ?? undefined;
    const tone = (k: number) => PART_TONES[k % PART_TONES.length];
    return (
      <section className="flex min-w-0 flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
        <div className="flex flex-col gap-0.5">
          <p className="font-serif text-headline-medium text-text-secondary">{props.title}</p>
          <p className="text-title-1-medium text-text-primary tabular-nums">{formatValue(total, unit)}</p>
        </div>
        <div className="flex h-8 w-full gap-[3px]" aria-hidden>
          {items.map((s, k) => (
            <span
              key={`${k}-${s.label}`}
              className={cx("h-full min-w-1.5 rounded-md first:rounded-s-xl last:rounded-e-xl", tone(k))}
              style={{ flexGrow: s.value, flexBasis: 0 }}
            />
          ))}
        </div>
        <ul className="flex flex-col">
          {items.map((s, k) => (
            <li key={`${k}-${s.label}`} className="grid grid-cols-[1fr_auto_2.75rem] items-center gap-3 px-1 py-1">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className={cx("size-2.5 shrink-0 rounded-[3px]", tone(k))} aria-hidden />
                <span className="truncate text-body-2-medium text-text-primary">{s.label}</span>
              </span>
              <span className="text-body-2-medium text-text-secondary tabular-nums">{formatValue(s.value, unit)}</span>
              <span className="text-end text-body-2-medium text-text-tertiary tabular-nums">{Math.round((s.value / total) * 100)}%</span>
            </li>
          ))}
        </ul>
      </section>
    );
  },
});

const NUMERIC = /^[-−+]?(PKR\s?)?[\d,.]+(\s?(units|kWh|%))?$/;

const Table = defineComponent({
  name: "Table",
  description: "The BoardUI table, for exact figures across a few rows (for example month, units, amount).",
  props: z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), z.number()]))),
  }),
  component: ({ props }) => {
    const columns = props.columns ?? [];
    const rows = props.rows ?? [];
    if (!columns.length) return null;
    const numeric = columns.map((_, c) => rows.length > 0 && rows.every((r) => typeof r[c] === "number" || NUMERIC.test(String(r[c] ?? "").trim())));
    const show = (v: unknown) => (typeof v === "number" ? v.toLocaleString("en-US") : String(v ?? ""));
    return (
      <div className="overflow-hidden rounded-2xl border border-border-table">
        <BoardTable aria-label={columns.join(", ")} size="sm">
          <TableHeader>
            {columns.map((c, i) => (
              <TableColumn key={i} id={`c${i}`} isRowHeader={i === 0} className={numeric[i] ? "text-end" : undefined}>
                {c}
              </TableColumn>
            ))}
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={i} id={`r${i}`}>
                {columns.map((_, c) => (
                  <TableCell key={c} className={numeric[c] ? "text-end tabular-nums" : undefined}>
                    {show(r[c])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </BoardTable>
      </div>
    );
  },
});

const Card = defineComponent({
  name: "Card",
  description: "The container for one visual answer: one to three blocks stacked.",
  props: z.object({
    children: z.array(z.union([StatRow.ref, BarChart.ref, LineChart.ref, Breakdown.ref, Table.ref])),
  }),
  component: ({ props, renderNode }) => <div className="flex min-w-0 flex-col gap-3">{renderNode(props.children)}</div>,
});

export const chatLibrary = createLibrary({
  root: "Card",
  components: [Card, StatRow, Stat, BarChart, LineChart, Series, Breakdown, Segment, Table],
  componentGroups: [
    { name: "Container", components: ["Card"] },
    { name: "Figures", components: ["StatRow", "Stat"] },
    {
      name: "Charts",
      components: ["BarChart", "LineChart", "Series"],
      notes: ["- Every Series has exactly one value per label, in the same order; use null where a label has no figure.", "- At most two Series per chart."],
    },
    { name: "Parts of a total", components: ["Breakdown", "Segment"] },
    { name: "Exact figures", components: ["Table"] },
  ],
});
