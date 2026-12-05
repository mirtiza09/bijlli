"use client";

import { useId, useState } from "react";
import { Area, Bar, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Chip } from "@/components/base/badges/chip";
import { useCountUp } from "@/hooks/use-count-up";
import { longMonth, type WindowPoint } from "@/lib/dashboard";
import { peerText, type PeerStats } from "@/lib/peers";
import { cx } from "@/utils/cx";
import { ActiveDot, Legend, costDelta } from "../charts/chart-parts";
import { PeerNote } from "./peer-note";

/**
 * Dashboard chart cards, built on BoardUI's Revenue and Orders chart cards
 * (same frame, count-up headline, delta chip and hover readout), with bill
 * data. For electricity, going up is bad, so increases read in rose.
 */

const rupees = (n: number) => `PKR ${Math.round(n).toLocaleString("en-US")}`;
const compactRupees = (n: number) => (Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`);
const kwh = (n: number) => `${Math.round(n).toLocaleString("en-US")} kWh`;

/** The peer line on both charts: a dotted deep green, apart from the lime data and grey last year. */
const PEER_STROKE = "var(--color-chart-green-1)";
const peerLegend = (p: PeerStats) => ({ label: p.ofAll ? "Median connection" : "Peer median", className: "bg-chart-green-1", dashed: true });

/** Sum of the peers' monthly medians over the months this view has a figure for, so totals compare like for like. */
function peerTotal(data: { peer: number | null }[], has: (i: number) => boolean) {
  let t = 0;
  let n = 0;
  data.forEach((d, i) => {
    if (has(i) && d.peer !== null) {
      t += d.peer;
      n++;
    }
  });
  return n ? t : null;
}

/** Monthly billed amount as an area, against the same month last year (or the average when last year isn't known). */
export function BilledAmountCard({
  data: points,
  average,
  peers,
  className,
}: {
  data: WindowPoint[];
  average: number | null;
  peers?: PeerStats | null;
  className?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const data = points.map((p) => ({ ...p, peer: peers?.months[p.month]?.billed ?? null }));
  const gradientId = useId();
  const comparable = data.filter((p) => p.billed !== null && p.prevBilled !== null);
  const useLastYear = comparable.length >= 3;

  const billed = data.filter((p) => p.billed !== null);
  const total = billed.reduce((a, p) => a + p.billed!, 0);
  const point = active !== null ? data[active] : null;

  const headline = point ? (point.billed ?? 0) : total;
  const comparison = point
    ? useLastYear
      ? point.prevBilled
      : average
    : useLastYear
      ? comparable.reduce((a, p) => a + p.prevBilled!, 0)
      : null;
  const comparedTo = point ? headline : useLastYear ? comparable.reduce((a, p) => a + p.billed!, 0) : null;
  const delta = costDelta(comparedTo, comparison);
  const display = useCountUp(Math.round(headline));
  const yMax = Math.max(1, ...data.flatMap((d) => [d.billed ?? 0, useLastYear ? (d.prevBilled ?? 0) : 0, average ?? 0, d.peer ?? 0]));
  const peerLine = peers
    ? point
      ? peerText(peers, point.billed, point.peer, rupees)
      : peerText(peers, total, peerTotal(data, (i) => data[i].billed !== null), rupees)
    : null;

  return (
    <section className={cx("flex h-[344px] w-full min-w-0 shrink-0 flex-col gap-6 rounded-2xl xl:flex-1 bg-background-secondary-default px-4 pt-4 pb-3", className)}>
      <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="font-serif text-headline-medium text-text-secondary">{point ? longMonth(point.month) : `Billed over ${billed.length} months`}</p>
          <div className="flex items-center gap-2">
            <p key={active ?? "total"} className="animate-number-fade text-title-1-medium whitespace-nowrap text-text-primary tabular-nums">
              {point && point.billed === null ? "No data" : rupees(display)}
            </p>
            {delta && (
              <Chip variant="bold" color={delta.color}>
                {delta.label}
              </Chip>
            )}
          </div>
          <p className="text-body-2-medium text-text-tertiary tabular-nums">
            {point
              ? comparison !== null && comparison !== undefined
                ? `${rupees(comparison)} ${useLastYear ? "a year earlier" : "monthly average"}`
                : "No figure a year earlier"
              : useLastYear
                ? `${rupees(comparison ?? 0)} for the same ${comparable.length} months last year`
                : average !== null
                  ? `Average ${rupees(average)} a month`
                  : "Add more bills to see trends"}
          </p>
          {peerLine && <PeerNote>{peerLine}</PeerNote>}
        </div>
        <Legend
          items={[
            { label: "Billed", className: "bg-chart-2-active" },
            useLastYear
              ? { label: "Last year", className: "bg-chart-neutral", dashed: true }
              : { label: "Average", className: "bg-chart-neutral", dashed: true },
            ...(peers ? [peerLegend(peers)] : []),
          ]}
        />
      </div>
      <div className="min-h-0 w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 4, right: 6, bottom: 0, left: 0 }}
            onMouseMove={(s) => {
              const i = Number(s?.activeTooltipIndex);
              if (s?.isTooltipActive && Number.isFinite(i)) setActive(i);
            }}
            onMouseLeave={() => setActive(null)}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-chart-2)" stopOpacity={0.35} />
                <stop offset="100%" stopColor="var(--color-chart-2)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <YAxis
              width={40}
              domain={[0, yMax * 1.1]}
              tickCount={4}
              tickFormatter={compactRupees}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "var(--color-text-tertiary)" }}
            />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={12} interval="preserveStartEnd" tick={{ fontSize: 13, fill: "var(--color-text-tertiary)" }} />
            <Tooltip content={() => null} cursor={{ stroke: "var(--color-chart-cursor)", strokeWidth: 1, strokeDasharray: "4 4" }} />
            {useLastYear ? (
              <Line type="monotone" dataKey="prevBilled" stroke="var(--color-chart-neutral)" strokeWidth={2} strokeDasharray="5 5" dot={false} activeDot={false} connectNulls />
            ) : average !== null ? (
              <ReferenceLine y={average} stroke="var(--color-chart-neutral)" strokeWidth={2} strokeDasharray="5 5" />
            ) : null}
            {peers && <Line type="monotone" dataKey="peer" stroke={PEER_STROKE} strokeWidth={2} strokeDasharray="2 4" strokeLinecap="round" dot={false} activeDot={false} connectNulls />}
            <Area type="monotone" dataKey="billed" stroke="none" fill={`url(#${gradientId})`} connectNulls />
            <Line type="monotone" dataKey="billed" stroke="var(--color-chart-2-active)" strokeWidth={2.5} dot={false} activeDot={<ActiveDot />} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

/** Units used per month as bars, beside the same month a year earlier when the bills show it. */
export function UnitsCard({ data: points, peers, className }: { data: WindowPoint[]; peers?: PeerStats | null; className?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const data = points.map((p) => ({ ...p, peer: peers?.months[p.month]?.units ?? null }));
  const withUnits = data.filter((p) => p.units !== null);
  const total = withUnits.reduce((a, p) => a + p.units!, 0);
  const comparable = data.filter((p) => p.units !== null && p.prevUnits !== null);
  const point = active !== null ? data[active] : null;

  const headline = point ? (point.units ?? 0) : total;
  const prevTotal = comparable.reduce((a, p) => a + p.prevUnits!, 0);
  const curComparable = comparable.reduce((a, p) => a + p.units!, 0);
  const delta = point ? costDelta(point.units, point.prevUnits) : comparable.length ? costDelta(curComparable, prevTotal) : null;
  const display = useCountUp(Math.round(headline));
  const yMax = Math.max(1, ...data.flatMap((d) => [d.units ?? 0, d.prevUnits ?? 0, d.peer ?? 0]));
  const peerLine = peers
    ? point
      ? peerText(peers, point.units, point.peer, kwh)
      : peerText(peers, total, peerTotal(data, (i) => data[i].units !== null), kwh)
    : null;
  const lastIndex = data.length - 1;

  return (
    <section className={cx("flex h-[344px] w-full min-w-0 shrink-0 flex-col gap-6 rounded-2xl xl:flex-1 bg-background-secondary-default px-4 pt-4 pb-3", className)}>
      <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="font-serif text-headline-medium text-text-secondary">{point ? longMonth(point.month) : `Units used over ${withUnits.length} months`}</p>
          <div className="flex items-center gap-2">
            <p key={active ?? "total"} className="animate-number-fade text-title-1-medium whitespace-nowrap text-text-primary tabular-nums">
              {point && point.units === null ? "No data" : `${display.toLocaleString("en-US")} kWh`}
            </p>
            {delta && (
              <Chip variant="bold" color={delta.color}>
                {delta.label}
              </Chip>
            )}
          </div>
          <p className="text-body-2-medium text-text-tertiary tabular-nums">
            {point
              ? point.prevUnits !== null
                ? `${point.prevUnits.toLocaleString("en-US")} kWh a year earlier`
                : "No figure a year earlier"
              : comparable.length
                ? `${prevTotal.toLocaleString("en-US")} kWh for the same ${comparable.length} month${comparable.length === 1 ? "" : "s"} last year`
                : "Add older bills to compare with last year"}
          </p>
          {peerLine && <PeerNote>{peerLine}</PeerNote>}
        </div>
        <Legend
          items={[
            { label: "This year", className: "bg-chart-2-active" },
            { label: "Last year", className: "bg-chart-neutral" },
            ...(peers ? [peerLegend(peers)] : []),
          ]}
        />
      </div>
      <div className="min-h-0 w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 4, right: 6, bottom: 0, left: 0 }}
            barCategoryGap="28%"
            barGap={3}
            onMouseMove={(s) => {
              const i = Number(s?.activeTooltipIndex);
              if (s?.isTooltipActive && Number.isFinite(i)) setActive(i);
            }}
            onMouseLeave={() => setActive(null)}
          >
            <YAxis
              width={40}
              domain={[0, yMax * 1.1]}
              tickCount={4}
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "var(--color-text-tertiary)" }}
            />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={12} interval="preserveStartEnd" tick={{ fontSize: 13, fill: "var(--color-text-tertiary)" }} />
            <Tooltip content={() => null} cursor={{ fill: "var(--color-chart-track)", opacity: 0.5 }} />
            <Bar dataKey="prevUnits" fill="var(--color-chart-neutral)" radius={[4, 4, 0, 0]} />
            <Bar
              dataKey="units"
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
            {peers && <Line type="monotone" dataKey="peer" stroke={PEER_STROKE} strokeWidth={2} strokeDasharray="2 4" strokeLinecap="round" dot={false} activeDot={false} connectNulls />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
