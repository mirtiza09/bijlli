import { getBills, legacyConnectionKey, type StoredBill } from "./bill-store";
import { connectionName } from "./connection-names";
import { addMonths } from "./facts";
import type { Level1WithLabels } from "./schema";

/**
 * Turns the stored bills into the dashboard's numbers. Pure functions, no
 * model calls: everything comes from values printed on the bills.
 *
 * Bills are grouped into connections (provider + tariff + sanctioned load,
 * since account numbers are never extracted). Each connection's monthly
 * series merges every bill's own month with the history table printed on
 * each bill, newest bill first, so adding bills only fills in more months.
 */

export const PROVIDER_NAMES: Record<string, string> = { KE: "K-Electric", LESCO: "LESCO", IESCO: "IESCO" };
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const isMonth = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}$/.test(s);
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export const shortMonth = (ym: string) => `${SHORT[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
export const longMonth = (ym: string) => `${LONG[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
export const monthName = (ym: string) => SHORT[Number(ym.slice(5, 7)) - 1];

export type MonthPoint = {
  month: string;
  units: number | null;
  billed: number | null;
  paid: number | null;
  /** True when the month is a bill's own month (not just a history row). */
  fromBill: boolean;
};

export type Connection = {
  key: string;
  /** The user's name for it, or the default label. */
  label: string;
  /** Provider · tariff · load, as printed on the latest bill. */
  defaultLabel: string;
  provider: string;
  /** Oldest bill month first. */
  bills: StoredBill[];
  latest: StoredBill;
  series: MonthPoint[];
};

const l1 = (b: StoredBill): Level1WithLabels => b.record.extraction.level1;
const billMonth = (b: StoredBill) => l1(b).bill_month ?? "";

/** Bills with the same account fingerprint are one connection; older bills without one fall back to provider, tariff and load. */
export function connectionKey(b: StoredBill) {
  return b.connectionId ? `id:${b.connectionId}` : legacyConnectionKey(b);
}

/** The user's name for the bill's connection, or provider · tariff · load. */
export function connectionLabel(b: StoredBill) {
  return connectionName(connectionKey(b)) ?? defaultConnectionLabel(b);
}

function baseLabel(b: StoredBill) {
  const l = l1(b);
  return [PROVIDER_NAMES[l.provider] ?? l.provider, l.tariff, l.sanctioned_load_kw !== null ? `${l.sanctioned_load_kw} kW` : null]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Provider · tariff · load. When another connection would get the same label,
 * the start of the account fingerprint is added ("· #4f2a"), never a name.
 */
export function defaultConnectionLabel(b: StoredBill, all: StoredBill[] = getBills()) {
  const base = baseLabel(b);
  if (!b.connectionId) return base;
  const key = connectionKey(b);
  const clash = all.some((o) => connectionKey(o) !== key && baseLabel(o) === base);
  return clash ? `${base} · #${b.connectionId.slice(0, 4)}` : base;
}

/** "K-Electric · April 2026" */
export function billTitle(b: StoredBill) {
  const l = l1(b);
  return `${PROVIDER_NAMES[l.provider] ?? l.provider} · ${isMonth(l.bill_month) ? longMonth(l.bill_month) : "unknown month"}`;
}

function seriesFor(bills: StoredBill[]): MonthPoint[] {
  const map = new Map<string, MonthPoint>();
  for (const b of bills) {
    const { level1: l, extras: x } = b.record.extraction;
    for (const h of x.history) {
      if (!isMonth(h.month)) continue;
      const old = map.get(h.month);
      if (old?.fromBill) {
        map.set(h.month, { ...old, paid: old.paid ?? h.payment });
        continue;
      }
      map.set(h.month, {
        month: h.month,
        units: h.units ?? old?.units ?? null,
        billed: h.bill_amount ?? old?.billed ?? null,
        paid: h.payment ?? old?.paid ?? null,
        fromBill: false,
      });
    }
    if (isMonth(l.bill_month)) {
      const old = map.get(l.bill_month);
      map.set(l.bill_month, {
        month: l.bill_month,
        units: l.units_consumed ?? old?.units ?? null,
        billed: l.current_bill ?? old?.billed ?? null,
        paid: old?.paid ?? null,
        fromBill: true,
      });
    }
  }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export function groupConnections(bills: StoredBill[]): Connection[] {
  const groups = new Map<string, StoredBill[]>();
  for (const b of bills) {
    const k = connectionKey(b);
    groups.set(k, [...(groups.get(k) ?? []), b]);
  }
  return [...groups.entries()]
    .map(([key, list]) => {
      const sorted = [...list].sort((a, b) => billMonth(a).localeCompare(billMonth(b)) || a.addedAt.localeCompare(b.addedAt));
      const latest = sorted[sorted.length - 1];
      const defaultLabel = defaultConnectionLabel(latest, bills);
      const label = connectionName(key) ?? defaultLabel;
      return { key, label, defaultLabel, provider: l1(latest).provider, bills: sorted, latest, series: seriesFor(sorted) };
    })
    .sort((a, b) => billMonth(b.latest).localeCompare(billMonth(a.latest)));
}

/** Adds several connections' series month by month. */
function combine(series: MonthPoint[][]): MonthPoint[] {
  if (series.length === 1) return series[0];
  const months = [...new Set(series.flat().map((p) => p.month))].sort();
  const add = (vals: (number | null)[]) => {
    const xs = vals.filter((v): v is number => v !== null);
    return xs.length ? r2(sum(xs)) : null;
  };
  return months.map((month) => {
    const pts = series.map((s) => s.find((p) => p.month === month)).filter((p): p is MonthPoint => !!p);
    return {
      month,
      units: add(pts.map((p) => p.units)),
      billed: add(pts.map((p) => p.billed)),
      paid: add(pts.map((p) => p.paid)),
      fromBill: pts.some((p) => p.fromBill),
    };
  });
}

export type BreakdownItem = { key: string; label: string; amount: number; kind: "charge" | "tax" };

const CHARGE_LABELS: Record<string, string> = {
  energy: "Energy",
  fixed: "Fixed charges",
  fpa: "Fuel adjustment",
  quarterly_adjustment: "Quarterly adjustment",
  surcharge: "Surcharges",
  meter_rent: "Meter rent",
  subsidy: "Subsidy",
  other: "Other charges",
};
const TAX_LABELS: Record<string, string> = {
  gst: "GST",
  electricity_duty: "Electricity duty",
  income_tax: "Income tax",
  municipal_tax: "Municipal tax",
  other_tax: "Other taxes",
};

export type AlertTone = "rose" | "orange" | "yellow" | "lime" | "sky" | "indigo" | "gray";
export type AlertIcon = "due" | "late" | "arrears" | "credit" | "spike" | "drop" | "fuel" | "solar" | "check" | "notice";
export type DashboardAlert = {
  id: string;
  icon: AlertIcon;
  tone: AlertTone;
  title: string;
  description: string;
  date: string;
  billId: string;
};

export type WindowPoint = {
  month: string;
  label: string;
  units: number | null;
  billed: number | null;
  paid: number | null;
  prevUnits: number | null;
  prevBilled: number | null;
};

export function daysBetween(fromIso: string, to: Date) {
  const [y, m, d] = fromIso.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d);
  const today = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((target - today) / 86_400_000);
}

export function summarize(all: StoredBill[], connectionFilter: string, today: Date) {
  const connections = groupConnections(all);
  const selected = connectionFilter === "all" ? connections : connections.filter((c) => c.key === connectionFilter);
  const latestBills = selected.map((c) => c.latest);
  const bills = selected.flatMap((c) => c.bills);
  const series = combine(selected.map((c) => c.series));
  const byMonth = new Map(series.map((p) => [p.month, p]));
  const latestMonth = series.length ? series[series.length - 1].month : null;

  // 12-month window ending at the latest month, each with the same month a year earlier.
  const window: WindowPoint[] = latestMonth
    ? Array.from({ length: 12 }, (_, i) => {
        const month = addMonths(latestMonth, i - 11);
        const p = byMonth.get(month);
        const prev = byMonth.get(addMonths(month, -12));
        return {
          month,
          label: monthName(month),
          units: p?.units ?? null,
          billed: p?.billed ?? null,
          paid: p?.paid ?? null,
          prevUnits: prev?.units ?? null,
          prevBilled: prev?.billed ?? null,
        };
      })
    : [];

  // Amount due now: the latest bill of each selected connection.
  const within = latestBills.map((b) => l1(b).payable_within_due_date).filter((v): v is number => v !== null);
  const after = latestBills.map((b) => l1(b).payable_after_due_date).filter((v): v is number => v !== null);
  const dueDates = latestBills.map((b) => l1(b).due_date).filter(isDate).sort();
  const nextDue = dueDates.find((d) => daysBetween(d, today) >= 0) ?? dueDates[dueDates.length - 1] ?? null;

  const latestPoint = latestMonth ? byMonth.get(latestMonth)! : null;
  const yearAgo = latestMonth ? byMonth.get(addMonths(latestMonth, -12)) : undefined;
  const unitsYoY =
    latestPoint?.units != null && yearAgo?.units ? r1(((latestPoint.units - yearAgo.units) / Math.abs(yearAgo.units)) * 100) : null;

  const last12 = window.filter((p) => p.billed !== null);
  const prior12 = window.filter((p) => p.prevBilled !== null);
  const units12 = window.filter((p) => p.units !== null);
  const avgBill = avg(last12.map((p) => p.billed!));
  const avgBillPrev = prior12.length >= 6 ? avg(prior12.map((p) => p.prevBilled!)) : null;
  const avgUnits = avg(units12.map((p) => p.units!));

  // Cost per unit across the latest bills.
  const rateOf = (bs: StoredBill[]) => {
    const pairs = bs.map(l1).filter((l) => l.current_bill !== null && (l.units_consumed ?? 0) > 0);
    return pairs.length ? r2(sum(pairs.map((l) => l.current_bill!)) / sum(pairs.map((l) => l.units_consumed!))) : null;
  };
  const rate = rateOf(latestBills);
  const prevRate = selected.length === 1 && selected[0].bills.length > 1 ? rateOf([selected[0].bills[selected[0].bills.length - 2]]) : null;

  // Where the money goes, across the latest bills.
  const items = new Map<string, BreakdownItem>();
  const addItem = (key: string, label: string, amount: number, kind: BreakdownItem["kind"]) => {
    const old = items.get(key);
    items.set(key, { key, label, kind, amount: r2((old?.amount ?? 0) + amount) });
  };
  for (const b of latestBills) {
    const l = l1(b);
    l.charges.forEach((c) => addItem(c.type, CHARGE_LABELS[c.type] ?? c.label, c.amount, "charge"));
    if (l.taxes.length) l.taxes.forEach((t) => addItem(t.type, TAX_LABELS[t.type] ?? t.label, t.amount, "tax"));
    else if (l.total_taxes) addItem("taxes_combined", "Taxes (combined)", l.total_taxes, "tax");
  }
  const breakdown = [...items.values()].filter((i) => i.amount !== 0).sort((a, b) => b.amount - a.amount);
  const taxTotal = sum(breakdown.filter((i) => i.kind === "tax").map((i) => i.amount));
  const breakdownTotal = sum(breakdown.map((i) => i.amount));

  // Seasons over the window.
  const season = (months: number[]) => {
    const xs = window.filter((p) => months.includes(Number(p.month.slice(5))) && p.units !== null).map((p) => p.units!);
    return xs.length ? Math.round(avg(xs)!) : null;
  };
  const summer = season([6, 7, 8]);
  const winter = season([12, 1, 2]);

  const peak = units12.length ? units12.reduce((a, b) => (b.units! > a.units! ? b : a)) : null;
  const low = units12.length ? units12.reduce((a, b) => (b.units! < a.units! ? b : a)) : null;

  // Next month: same month last year scaled by this year's change; else the latest 3-month average.
  let forecast: { month: string; units: number; amount: number | null; method: string } | null = null;
  if (latestMonth && latestPoint?.units != null) {
    const next = addMonths(latestMonth, 1);
    const lastYearNext = byMonth.get(addMonths(next, -12))?.units ?? null;
    const ratio = yearAgo?.units && latestPoint.units > 0 ? latestPoint.units / yearAgo.units : null;
    const recent = series.filter((p) => p.units !== null).slice(-3).map((p) => p.units!);
    const est = lastYearNext !== null ? lastYearNext * (ratio ?? 1) : avg(recent);
    if (est !== null) {
      forecast = {
        month: next,
        units: Math.round(est),
        amount: rate !== null ? Math.round(est * rate) : null,
        method:
          lastYearNext !== null
            ? ratio !== null
              ? `${longMonth(addMonths(next, -12))} (${lastYearNext} units), adjusted by this year's change`
              : `${longMonth(addMonths(next, -12))} (${lastYearNext} units)`
            : "the average of the latest 3 months",
      };
    }
  }

  const alerts = buildAlerts(selected, today);

  return {
    connections,
    selected,
    bills,
    latestBills,
    series,
    window,
    latestMonth,
    payable: {
      within: within.length ? r2(sum(within)) : null,
      after: after.length ? r2(sum(after)) : null,
      nextDue,
      daysLeft: nextDue ? daysBetween(nextDue, today) : null,
    },
    latestUnits: latestPoint?.units ?? null,
    unitsYoY,
    avgBill: avgBill === null ? null : Math.round(avgBill),
    avgBillPrev: avgBillPrev === null ? null : Math.round(avgBillPrev),
    billedMonths: last12.length,
    avgUnits: avgUnits === null ? null : Math.round(avgUnits),
    totalUnits12: units12.length ? Math.round(sum(units12.map((p) => p.units!))) : null,
    totalBilled12: last12.length ? Math.round(sum(last12.map((p) => p.billed!))) : null,
    rate,
    prevRate,
    breakdown,
    breakdownTotal: r2(breakdownTotal),
    taxShare: breakdownTotal > 0 ? r1((taxTotal / breakdownTotal) * 100) : null,
    summer,
    winter,
    peak: peak ? { month: peak.month, units: peak.units! } : null,
    low: low ? { month: low.month, units: low.units! } : null,
    forecast,
    alerts,
  };
}

export type DashboardSummary = ReturnType<typeof summarize>;

const isDate = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const pkr = (n: number) => `PKR ${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${SHORT[m - 1]} ${y}`;
};

function buildAlerts(selected: Connection[], today: Date): DashboardAlert[] {
  const out: DashboardAlert[] = [];
  for (const c of selected) {
    const b = c.latest;
    const l = l1(b);
    const x = b.record.extraction.extras;
    const date = isMonth(l.bill_month) ? shortMonth(l.bill_month) : "Bill";
    const who = selected.length > 1 ? `${c.label}: ` : "";
    const push = (a: Omit<DashboardAlert, "id" | "date" | "billId">) => out.push({ ...a, id: `${b.id}-${out.length}`, date, billId: b.id });

    if (isDate(l.due_date) && l.payable_within_due_date !== null) {
      const days = daysBetween(l.due_date, today);
      push(
        days >= 0
          ? {
              icon: "due",
              tone: days <= 3 ? "rose" : "orange",
              title: `${who}${days === 0 ? "Due today" : `Due in ${days} day${days === 1 ? "" : "s"}`}`,
              description: `Pay ${pkr(l.payable_within_due_date)} by ${fmtDate(l.due_date)}.`,
            }
          : {
              icon: "due",
              tone: "gray",
              title: `${who}Due date passed`,
              description: `This bill was due on ${fmtDate(l.due_date)}. If it is still unpaid, ${
                l.payable_after_due_date !== null ? `${pkr(l.payable_after_due_date)} now applies` : "a late surcharge applies"
              }.`,
            },
      );
    }
    if (l.payable_after_due_date !== null && l.payable_within_due_date !== null && l.payable_after_due_date > l.payable_within_due_date) {
      push({
        icon: "late",
        tone: "rose",
        title: `${who}Late fee of ${pkr(l.payable_after_due_date - l.payable_within_due_date)}`,
        description: `Paying after the due date raises the bill from ${pkr(l.payable_within_due_date)} to ${pkr(l.payable_after_due_date)}.`,
      });
    }
    if ((l.arrears ?? 0) >= 1) {
      push({ icon: "arrears", tone: "rose", title: `${who}Arrears of ${pkr(l.arrears!)}`, description: "An unpaid balance from earlier bills was added to this one." });
    } else if ((l.arrears ?? 0) <= -1) {
      push({ icon: "credit", tone: "lime", title: `${who}Credit of ${pkr(l.arrears!)}`, description: "A credit from earlier bills was taken off this one." });
    }
    const prev = c.series.filter((p) => p.month < (l.bill_month ?? "") && p.units !== null).slice(-12);
    const a12 = avg(prev.map((p) => p.units!));
    if (a12 && l.units_consumed !== null && prev.length >= 6) {
      const change = ((l.units_consumed - a12) / a12) * 100;
      if (change >= 20) {
        push({ icon: "spike", tone: "orange", title: `${who}Usage ${Math.round(change)}% above average`, description: `${l.units_consumed} units against a 12-month average of ${Math.round(a12)}.` });
      } else if (change <= -20) {
        push({ icon: "drop", tone: "lime", title: `${who}Usage ${Math.round(-change)}% below average`, description: `${l.units_consumed} units against a 12-month average of ${Math.round(a12)}.` });
      }
    }
    const fpa = l.charges.filter((ch) => ch.type === "fpa");
    if (fpa.length) {
      const total = sum(fpa.map((f) => f.amount));
      const month = x.fpa_lines.find((f) => f.reference_month)?.reference_month;
      push({
        icon: "fuel",
        tone: total < 0 ? "lime" : "yellow",
        title: `${who}Fuel adjustment ${total < 0 ? "credit" : "charge"} of ${pkr(total)}`,
        description: `${month && isMonth(month) ? `For ${longMonth(month)} fuel costs. ` : ""}This changes every month with fuel prices.`,
      });
    }
    if (x.net_metering.is_net_metered) {
      push({ icon: "solar", tone: "sky", title: `${who}Net-metered connection`, description: x.net_metering.evidence || "Units exported to the grid are credited on this bill." });
    }
    if (b.record.validation.issues.length) {
      push({
        icon: "check",
        tone: "gray",
        title: `${who}Check the printed totals`,
        description: "Some totals on this bill don't add up exactly. Amounts are shown as printed; open the bill to compare them with the image.",
      });
    }
    for (const note of x.bill_notes.slice(0, 2)) {
      push({ icon: "notice", tone: "indigo", title: `${who}Notice from ${PROVIDER_NAMES[l.provider] ?? l.provider}`, description: note });
    }
  }
  return out;
}
