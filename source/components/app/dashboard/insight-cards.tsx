"use client";

import {
  RiAlarmWarningLine,
  RiArrowDownLine,
  RiCalendarScheduleLine,
  RiCheckDoubleLine,
  RiFireLine,
  RiFlashlightLine,
  RiGasStationLine,
  RiInformationLine,
  RiMegaphoneLine,
  RiMoneyDollarCircleLine,
  RiSnowflakeLine,
  RiSunLine,
} from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import { useState } from "react";
import { useCountUp } from "@/hooks/use-count-up";
import { Meter } from "@/components/base/meter/meter";
import { longMonth, type AlertIcon, type BreakdownItem, type DashboardSummary } from "@/lib/dashboard";
import { peerText, type PeerStats } from "@/lib/peers";
import { cx } from "@/utils/cx";
import { CHARGE_TONES, TAX_TONES } from "../charts/chart-parts";
import { useChat } from "../chat-state";
import { PeerNote } from "./peer-note";

const card = "flex min-w-0 flex-col rounded-2xl bg-background-secondary-default";

/* ------------------------------------ cost breakdown ------------------------------------ */

// Charges in solid lime shades, taxes in hatched deeper greens (see
// chart-parts), so the split between what the utility charges and what the
// government adds reads at a glance.

const rupees = (n: number) => `PKR ${Math.round(n).toLocaleString("en-US")}`;
const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

type Slice = BreakdownItem & { tone: string };

/** Charges and taxes of the latest bill as one segmented bar with a grouped legend. */
export function CostBreakdownCard({ s, peers }: { s: DashboardSummary; peers?: PeerStats | null }) {
  const [hover, setHover] = useState<string | null>(null);
  const byAmount = (a: BreakdownItem, b: BreakdownItem) => b.amount - a.amount;
  const charges: Slice[] = s.breakdown
    .filter((i) => i.amount > 0 && i.kind === "charge")
    .sort(byAmount)
    .map((i, n) => ({ ...i, tone: CHARGE_TONES[n % CHARGE_TONES.length] }));
  const taxes: Slice[] = s.breakdown
    .filter((i) => i.amount > 0 && i.kind === "tax")
    .sort(byAmount)
    .map((i, n) => ({ ...i, tone: TAX_TONES[n % TAX_TONES.length] }));
  const credits = s.breakdown.filter((i) => i.amount < 0);
  const slices = [...charges, ...taxes];
  const total = slices.reduce((a, i) => a + i.amount, 0);
  const focus = slices.find((i) => i.key === hover) ?? null;
  const display = useCountUp(Math.round(focus ? focus.amount : total));
  const months = [...new Set(s.latestBills.map((b) => b.record.extraction.level1.bill_month).filter(Boolean))] as string[];
  const peerLine = !peers
    ? null
    : focus
      ? peerText(peers, focus.amount, peers.breakdown[focus.key] ?? 0, rupees)
      : `${peerText(peers, total, peers.breakdownTotal, rupees)}${peers.taxShare !== null ? ` · ${Math.round(peers.taxShare)}% tax` : ""}`;

  return (
    <section className={cx(card, "gap-5 p-4")}>
      <div className="flex flex-col gap-0.5">
        <p className="font-serif text-headline-medium text-text-secondary">
          {focus ? focus.label : "Where the money goes"}
        </p>
        <p key={focus?.key ?? "total"} className="animate-number-fade text-title-1-medium whitespace-nowrap text-text-primary tabular-nums">
          {rupees(display)}
        </p>
        <p className="text-body-2-medium text-text-tertiary">
          {focus
            ? `${share(focus.amount, total)}% of the charges${focus.kind === "tax" ? " · tax" : ""}`
            : `${months.length === 1 ? longMonth(months[0]) : "Latest bill of each connection"} · before credits`}
        </p>
        {peerLine && <PeerNote>{peerLine}</PeerNote>}
      </div>

      {slices.length === 0 ? (
        <p className="text-body-regular text-text-tertiary">The latest bill has no itemised charges.</p>
      ) : (
        <>
          <div className="flex h-10 w-full gap-[3px]" aria-hidden onMouseLeave={() => setHover(null)}>
            {slices.map((i) => (
              <div
                key={i.key}
                onMouseEnter={() => setHover(i.key)}
                className={cx(
                  "h-full min-w-1.5 rounded-md transition-opacity duration-200 first:rounded-s-xl last:rounded-e-xl",
                  i.tone,
                  hover && hover !== i.key && "opacity-25",
                )}
                style={{ flexGrow: i.amount, flexBasis: 0 }}
              />
            ))}
          </div>

          <div className="flex flex-col gap-4">
            <LegendGroup title="Charges" items={charges} total={total} hover={hover} setHover={setHover} />
            <LegendGroup title="Taxes and duties" items={taxes} total={total} hover={hover} setHover={setHover} />
            {credits.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="px-2 text-caption-1-semibold text-text-tertiary uppercase">Credits</p>
                {credits.map((i) => (
                  <div key={i.key} className="flex items-center justify-between gap-3 px-2 py-1">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <RiArrowDownLine className="size-3 shrink-0 text-status-lime-text" aria-hidden />
                      <span className="truncate text-body-2-medium text-text-primary">{i.label}</span>
                    </span>
                    <span className="text-body-2-medium text-status-lime-text tabular-nums">−{rupees(Math.abs(i.amount))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          {credits.length > 0 && (
            <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-separator-border px-2 pt-3">
              <p className="text-body-2-medium text-text-secondary">After credits</p>
              <p className="text-headline-semibold text-text-primary tabular-nums">{rupees(total + credits.reduce((a, i) => a + i.amount, 0))}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function LegendGroup({
  title,
  items,
  total,
  hover,
  setHover,
}: {
  title: string;
  items: Slice[];
  total: number;
  hover: string | null;
  setHover: (key: string | null) => void;
}) {
  if (items.length === 0) return null;
  const subtotal = items.reduce((a, i) => a + i.amount, 0);
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-baseline justify-between gap-3 px-2 pb-1">
        <p className="text-caption-1-semibold text-text-tertiary uppercase">{title}</p>
        <p className="text-caption-1-semibold text-text-tertiary tabular-nums">
          {rupees(subtotal)} · {share(subtotal, total)}%
        </p>
      </div>
      <ul className="flex flex-col">
        {items.map((i) => (
          <li
            key={i.key}
            onMouseEnter={() => setHover(i.key)}
            onMouseLeave={() => setHover(null)}
            className={cx(
              "grid grid-cols-[1fr_auto_2.75rem] items-center gap-3 rounded-lg px-2 py-1.5 transition-colors duration-150",
              hover === i.key && "bg-background-primary-default",
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className={cx("size-2.5 shrink-0 rounded-[3px]", i.tone)} aria-hidden />
              <span className="truncate text-body-2-medium text-text-primary">{i.label}</span>
            </span>
            <span className="text-body-2-medium text-text-secondary tabular-nums">{rupees(i.amount)}</span>
            <span className="text-end text-body-2-medium text-text-tertiary tabular-nums">{share(i.amount, total)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------ alerts ------------------------------------------ */

const ALERT_ICONS: Record<AlertIcon, RemixiconComponentType> = {
  due: RiCalendarScheduleLine,
  late: RiAlarmWarningLine,
  arrears: RiMoneyDollarCircleLine,
  credit: RiCheckDoubleLine,
  spike: RiFireLine,
  drop: RiArrowDownLine,
  fuel: RiGasStationLine,
  solar: RiSunLine,
  check: RiInformationLine,
  notice: RiMegaphoneLine,
};
// Every alert icon sits in the soft lime circle of the canonical button
// (button-ghost tokens); the title and copy carry how urgent it is.
const ALERT_ICON_CIRCLE = "bg-button-ghost-background text-button-ghost-foreground";

/** Alert feed in the style of BoardUI's Important Alerts card. */
export function AlertsCard({ s }: { s: DashboardSummary }) {
  const { viewBill } = useChat();
  const [scrolled, setScrolled] = useState(false);
  return (
    <section className={cx(card, "h-[440px] gap-4 overflow-hidden rounded-[20px] lg:h-auto lg:min-h-[440px] border border-background-secondary-default px-2.5 pt-2.5")}>
      <div className="flex items-baseline gap-1.5 px-1.5 pt-1.5">
        <p className="font-serif text-headline-medium text-text-secondary">Things to know</p>
        <span className="text-caption-1-medium text-text-tertiary">{s.alerts.length}</span>
      </div>
      {/* The list is taken out of flow so the card matches its row (set by the
          neighbouring cards) instead of setting it; it scrolls when longer. */}
      <div className="relative min-h-0 flex-1">
        <div
          className="absolute inset-0 flex flex-col gap-2.5 overflow-y-auto overscroll-contain pb-2.5"
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
        >
          {s.alerts.length === 0 && (
            <p className="px-1.5 text-body-regular text-text-tertiary">Nothing needs your attention on the latest bill.</p>
          )}
          {s.alerts.map((a, i) => {
            const Icon = ALERT_ICONS[a.icon];
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => viewBill(a.billId)}
                style={{ transitionDelay: `${i * 40}ms` }}
                className={cx(
                  "flex w-full shrink-0 flex-col gap-2 rounded-2lg bg-background-inner-default p-2.5 text-start",
                  "transition-[opacity,translate] duration-300 ease-out starting:opacity-0 motion-safe:starting:translate-y-1",
                  "outline-none hover:bg-background-primary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                )}
              >
                <span className="flex w-full items-start justify-between gap-2">
                  <span className={cx("flex size-8 shrink-0 items-center justify-center rounded-full", ALERT_ICON_CIRCLE)}>
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="rounded-full bg-background-secondary-default px-2 py-0.5 text-caption-1-medium text-text-secondary">{a.date}</span>
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-body-medium text-text-primary">{a.title}</span>
                  <span className="text-body-2-regular text-text-secondary">{a.description}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div
          aria-hidden
          className={cx(
            "pointer-events-none absolute inset-x-0 top-0 h-6 bg-linear-to-b from-background-secondary-default to-transparent transition-opacity",
            scrolled ? "opacity-100" : "opacity-0",
          )}
        />
      </div>
    </section>
  );
}

/* ------------------------------------------ outlook ------------------------------------------ */

export function OutlookCard({ s, peers }: { s: DashboardSummary; peers?: PeerStats | null }) {
  const seasonMax = Math.max(s.summer ?? 0, s.winter ?? 0, peers?.summer ?? 0, peers?.winter ?? 0, 1);
  const kwh = (n: number) => `${Math.round(n).toLocaleString("en-US")} kWh`;
  const perUnit = (n: number) => `PKR ${n.toFixed(2)}`;
  return (
    <section className={cx(card, "gap-4 p-4")}>
      <p className="font-serif text-headline-medium text-text-secondary">Outlook</p>

      <div className="flex flex-col gap-1 rounded-2lg bg-background-primary-default p-3">
        <p className="flex items-center gap-1.5 text-body-2-medium text-text-tertiary">
          <RiFlashlightLine className="size-3.5" aria-hidden />
          {s.forecast ? `${longMonth(s.forecast.month)} estimate` : "Next month"}
        </p>
        {s.forecast ? (
          <>
            <p className="text-title-2-medium text-text-primary tabular-nums">
              ~{s.forecast.units.toLocaleString("en-US")} kWh
              {s.forecast.amount !== null && <span className="text-headline-regular text-text-secondary"> · ~{rupees(s.forecast.amount)}</span>}
            </p>
            <p className="text-body-2-regular text-text-tertiary">Based on {s.forecast.method}, at the latest cost per unit.</p>
          </>
        ) : (
          <p className="text-body-regular text-text-tertiary">Not enough history yet.</p>
        )}
        {peers && (
          <PeerNote className="mt-1">
            {peerText(peers, s.forecast?.units ?? null, peers.forecastUnits, (n) => `~${kwh(n)}`)}
            {peers.forecastAmount !== null && ` · ~${rupees(peers.forecastAmount)}`}
          </PeerNote>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-0.5 rounded-2lg bg-background-primary-default p-3">
          <p className="text-body-2-medium text-text-tertiary">Set aside monthly</p>
          <p className="text-headline-semibold text-text-primary tabular-nums">{s.avgBill !== null ? rupees(s.avgBill) : "—"}</p>
          <p className="text-caption-1-regular text-text-tertiary">Average of {s.billedMonths} billed months</p>
          {peers && <PeerNote className="mt-1 text-caption-1-medium">{peerText(peers, s.avgBill, peers.avgBill, rupees, true)}</PeerNote>}
        </div>
        <div className="flex flex-col gap-0.5 rounded-2lg bg-background-primary-default p-3">
          <p className="text-body-2-medium text-text-tertiary">Cost per unit</p>
          <p className="text-headline-semibold text-text-primary tabular-nums">{s.rate !== null ? `PKR ${s.rate.toFixed(2)}` : "—"}</p>
          <p className="text-caption-1-regular text-text-tertiary">Latest bill, taxes included</p>
          {peers && <PeerNote className="mt-1 text-caption-1-medium">{peerText(peers, s.rate, peers.rate, perUnit, true)}</PeerNote>}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <p className="text-body-2-medium text-text-secondary">Average units a month by season</p>
        <Meter
          label={
            <span className="flex items-center gap-1.5">
              <RiSunLine className="size-4 text-foreground-icon-tertiary" aria-hidden /> Summer (Jun–Aug)
            </span>
          }
          value={s.summer ?? 0}
          maxValue={seasonMax}
          valueLabel={s.summer !== null ? `${s.summer} kWh` : "No data"}
          tone="brand"
          size="sm"
          description={peers ? <PeerNote>{peerText(peers, s.summer, peers.summer, kwh)}</PeerNote> : undefined}
        />
        <Meter
          label={
            <span className="flex items-center gap-1.5">
              <RiSnowflakeLine className="size-4 text-foreground-icon-tertiary" aria-hidden /> Winter (Dec–Feb)
            </span>
          }
          value={s.winter ?? 0}
          maxValue={seasonMax}
          valueLabel={s.winter !== null ? `${s.winter} kWh` : "No data"}
          tone="brand-soft"
          size="sm"
          description={peers ? <PeerNote>{peerText(peers, s.winter, peers.winter, kwh)}</PeerNote> : undefined}
        />
        {s.peak && s.low && (
          <p className="text-body-2-regular text-text-tertiary">
            Highest: {longMonth(s.peak.month)} ({s.peak.units} kWh). Lowest: {longMonth(s.low.month)} ({s.low.units} kWh).
          </p>
        )}
      </div>
    </section>
  );
}
