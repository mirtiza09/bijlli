"use client";

import { useState } from "react";
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Chip } from "@/components/base/badges/chip";
import { useCountUp } from "@/hooks/use-count-up";
import { cx } from "@/utils/cx";

/**
 * Consumption history printed on the bill, adapted from BoardUI's Orders Chart
 * Card: one bar per month, the current bill month highlighted, and the
 * headline swapping to the hovered month.
 */

export type UsagePoint = { label: string; fullLabel: string; units: number; isCurrent: boolean };

export function UsageChartCard({ data, average, className }: { data: UsagePoint[]; average: number | null; className?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const current = data.find((d) => d.isCurrent) ?? data[data.length - 1];
  const point = active !== null && active < data.length ? data[active] : current;
  const display = useCountUp(Math.round(point?.units ?? 0));
  const delta = average && point ? ((point.units - average) / Math.abs(average)) * 100 : null;
  const values = data.map((d) => d.units);
  const yMin = Math.min(0, ...values);

  return (
    <section
      className={cx("flex h-[344px] min-w-0 flex-col gap-6 rounded-2xl bg-background-secondary-default px-4 pt-4 pb-3", className)}
    >
      <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-body-medium text-text-secondary">{point ? point.fullLabel : "Units"}</p>
          <div className="flex items-center gap-2">
            <p key={active ?? "current"} className="animate-number-fade text-title-1-medium whitespace-nowrap text-text-primary tabular-nums">
              {display.toLocaleString("en-US")} units
            </p>
            {delta !== null && Number.isFinite(delta) && (
              <Chip variant="bold" color={delta > 0 ? "rose" : delta < 0 ? "lime" : "neutral"}>
                {delta > 0 ? "+" : ""}
                {delta.toFixed(1)}%
              </Chip>
            )}
          </div>
          <p className="text-body-2-medium text-text-tertiary tabular-nums">
            {average !== null ? `vs ${average.toLocaleString("en-US")} units 12-month average` : "No average available"}
          </p>
        </div>
        <dl className="flex shrink-0 items-center gap-4 text-body-2-medium text-text-secondary">
          <div className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-chart-2-active" aria-hidden />
            <dt>Current bill month</dt>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-chart-neutral" aria-hidden />
            <dt>History</dt>
          </div>
        </dl>
      </div>

      <div className="min-h-0 w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 4, right: 6, bottom: 0, left: 0 }}
            barCategoryGap="24%"
            onMouseMove={(state) => {
              const index = Number(state?.activeTooltipIndex);
              if (state?.isTooltipActive && Number.isFinite(index)) setActive(index);
            }}
            onMouseLeave={() => setActive(null)}
          >
            <YAxis
              width={44}
              domain={[yMin < 0 ? "auto" : 0, "auto"]}
              allowDecimals={false}
              tickCount={4}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "var(--color-text-tertiary)" }}
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={12}
              interval="preserveStartEnd"
              tick={{ fontSize: 12, fill: "var(--color-text-tertiary)" }}
            />
            {average !== null && <ReferenceLine y={average} stroke="var(--color-text-tertiary)" strokeDasharray="4 4" />}
            {yMin < 0 && <ReferenceLine y={0} stroke="var(--color-text-tertiary)" />}
            <Tooltip content={() => null} cursor={{ fill: "var(--color-chart-track)", opacity: 0.5 }} />
            <Bar dataKey="units" radius={[4, 4, 0, 0]} isAnimationActive animationDuration={450}>
              {data.map((d) => (
                <Cell key={d.label} fill={d.isCurrent ? "var(--color-chart-2-active)" : "var(--color-chart-neutral)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
