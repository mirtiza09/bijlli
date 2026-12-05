"use client";

import { useId, useState } from "react";
import { Area, Bar, BarChart, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Chip } from "@/components/base/badges/chip";
import { useCountUp } from "@/hooks/use-count-up";
import { cx } from "@/utils/cx";
import { AXIS_TICK_X, AXIS_TICK_Y, ActiveDot, Legend, costDelta } from "./chart-parts";

/**
 * A general BoardUI chart card for labelled series: the Revenue card's area
 * ("area") or the Orders card's bars ("bar"), with its serif heading,
 * count-up headline, delta chip, sub line and hover readout. The first series
 * is the lime one; a second series is the grey comparison (last year).
 * The assistant's generated charts render through this.
 */

export type ChartUnit = "PKR" | "units" | "kWh" | "%" | "none";
export type ChartSeries = { name: string; values: (number | null)[] };

export function formatValue(n: number, unit: ChartUnit | undefined) {
  if (!Number.isFinite(n)) return "–";
  const body = n.toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 100 && !Number.isInteger(n) ? 2 : 0 });
  switch (unit) {
    case "PKR":
      return `PKR ${body}`;
    case "units":
      return `${body} units`;
    case "kWh":
      return `${body} kWh`;
    case "%":
      return `${body}%`;
    default:
      return body;
  }
}

const compact = (n: number) => (Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`);
const sum = (xs: (number | null)[]) => xs.reduce<number>((a, v) => a + (typeof v === "number" ? v : 0), 0);

export function SeriesChartCard({
  kind,
  title,
  labels,
  series,
  unit,
  summary,
  className,
}: {
  kind: "bar" | "area";
  title: string;
  labels: string[];
  series: ChartSeries[];
  unit?: ChartUnit;
  /** Headline when nothing is hovered: the first series' total, or its latest value. */
  summary?: "total" | "latest";
  className?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const gradientId = useId();
  const [main, compare] = series;
  const mode = summary ?? (unit === "%" || unit === "none" ? "latest" : "total");

  const data = labels.map((label, i) => ({ label, main: main?.values[i] ?? null, compare: compare?.values[i] ?? null }));
  const lastIndex = (() => {
    for (let i = data.length - 1; i >= 0; i--) if (data[i].main !== null) return i;
    return data.length - 1;
  })();
  const point = active !== null ? data[active] : null;

  // Headline, the figure it's compared with, and the sub line.
  const comparable = data.filter((d) => d.main !== null && d.compare !== null);
  let headline: number | null;
  let delta: ReturnType<typeof costDelta>;
  let subline: string;
  if (point) {
    headline = point.main;
    delta = costDelta(point.main, point.compare);
    subline = compare ? (point.compare !== null ? `${formatValue(point.compare, unit)} · ${compare.name}` : `No ${compare.name.toLowerCase()} figure`) : point.label;
  } else if (mode === "latest") {
    const last = data[lastIndex];
    headline = last?.main ?? null;
    delta = last ? costDelta(last.main, last.compare) : null;
    subline = last ? (compare && last.compare !== null ? `${last.label} · ${formatValue(last.compare, unit)} ${compare.name.toLowerCase()}` : last.label) : "";
  } else {
    headline = sum(data.map((d) => d.main));
    delta = comparable.length ? costDelta(sum(comparable.map((d) => d.main)), sum(comparable.map((d) => d.compare))) : null;
    subline =
      compare && comparable.length
        ? `${formatValue(sum(comparable.map((d) => d.compare)), unit)} ${compare.name.toLowerCase()}${comparable.length < data.length ? `, same ${comparable.length}` : ""}`
        : `${labels[0] ?? ""}${labels.length > 1 ? ` – ${labels[labels.length - 1]}` : ""}`;
  }
  const display = useCountUp(Math.round(headline ?? 0));

  const onMouseMove = (s: { activeTooltipIndex?: number | string | null; isTooltipActive?: boolean }) => {
    const i = Number(s?.activeTooltipIndex);
    if (s?.isTooltipActive && Number.isFinite(i)) setActive(i);
  };
  const yAxis = (
    <YAxis
      width={40}
      domain={[0, "auto"]}
      tickCount={4}
      allowDecimals={false}
      tickFormatter={compact}
      tickLine={false}
      axisLine={false}
      tick={AXIS_TICK_Y}
    />
  );
  const xAxis = <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={12} interval="preserveStartEnd" tick={AXIS_TICK_X} />;

  return (
    <section className={cx("flex h-[320px] w-full min-w-0 flex-col gap-5 rounded-2xl bg-background-secondary-default px-4 pt-4 pb-3", className)}>
      <div className="flex w-full flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="font-serif text-headline-medium text-text-secondary">{point ? point.label : title}</p>
          <div className="flex items-center gap-2">
            <p key={active ?? "summary"} className="animate-number-fade text-title-1-medium whitespace-nowrap text-text-primary tabular-nums">
              {headline === null ? "No data" : formatValue(display, unit)}
            </p>
            {delta && (
              <Chip variant="bold" color={delta.color}>
                {delta.label}
              </Chip>
            )}
          </div>
          {subline && <p className="text-body-2-medium text-text-tertiary tabular-nums">{subline}</p>}
        </div>
        {series.length > 1 && (
          <Legend
            items={[
              { label: main.name, className: "bg-chart-2-active" },
              { label: compare.name, className: "bg-chart-neutral", dashed: kind === "area" },
            ]}
          />
        )}
      </div>
      <div className="min-h-0 w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          {kind === "bar" ? (
            <BarChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: 0 }} barCategoryGap="28%" barGap={3} onMouseMove={onMouseMove} onMouseLeave={() => setActive(null)}>
              {yAxis}
              {xAxis}
              <Tooltip content={() => null} cursor={{ fill: "var(--color-chart-track)", opacity: 0.5 }} />
              {compare && <Bar dataKey="compare" fill="var(--color-chart-neutral)" radius={[4, 4, 0, 0]} />}
              <Bar
                dataKey="main"
                radius={[4, 4, 0, 0]}
                shape={(props: unknown) => {
                  const p = props as { x: number; y: number; width: number; height: number; index: number };
                  return (
                    <rect
                      x={p.x}
                      y={p.y}
                      width={p.width}
                      height={Math.max(0, p.height)}
                      rx={4}
                      fill={p.index === lastIndex ? "var(--color-chart-2-active)" : "var(--color-chart-2)"}
                    />
                  );
                }}
              />
            </BarChart>
          ) : (
            <ComposedChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: 0 }} onMouseMove={onMouseMove} onMouseLeave={() => setActive(null)}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-chart-2)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--color-chart-2)" stopOpacity={0} />
                </linearGradient>
              </defs>
              {yAxis}
              {xAxis}
              <Tooltip content={() => null} cursor={{ stroke: "var(--color-chart-cursor)", strokeWidth: 1, strokeDasharray: "4 4" }} />
              {compare && (
                <Line type="monotone" dataKey="compare" stroke="var(--color-chart-neutral)" strokeWidth={2} strokeDasharray="5 5" dot={false} activeDot={false} connectNulls />
              )}
              <Area type="monotone" dataKey="main" stroke="none" fill={`url(#${gradientId})`} connectNulls />
              <Line type="monotone" dataKey="main" stroke="var(--color-chart-2-active)" strokeWidth={2.5} dot={false} activeDot={<ActiveDot />} connectNulls />
            </ComposedChart>
          )}
        </ResponsiveContainer>
      </div>
    </section>
  );
}
