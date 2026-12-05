import type { ExtractionResult } from "./schema";

/**
 * Deterministic calculations behind the Level 2 answers. The LLM only phrases
 * these numbers; it never does the arithmetic. Every figure is derived from
 * values printed on the bill.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}
export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (part: number, whole: number) => (whole === 0 ? null : r1((part / whole) * 100));
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const isMonth = (s: string | null): s is string => !!s && /^\d{4}-\d{2}$/.test(s);

interface Point {
  month: string;
  label: string;
  units: number | null;
  bill: number | null;
  payment: number | null;
  payment_date: string | null;
  status: string | null;
}

function buildHistory(r: ExtractionResult): { all: Point[]; current: Point | null; prev12: Point[] } {
  const l = r.level1;
  const byMonth = new Map<string, Point>();
  for (const h of r.extras.history) {
    if (!isMonth(h.month)) continue;
    const old = byMonth.get(h.month);
    byMonth.set(h.month, {
      month: h.month,
      label: monthLabel(h.month),
      units: h.units ?? old?.units ?? null,
      bill: h.bill_amount ?? old?.bill ?? null,
      payment: h.payment ?? old?.payment ?? null,
      payment_date: h.payment_date ?? old?.payment_date ?? null,
      status: h.status ?? old?.status ?? null,
    });
  }
  let current: Point | null = null;
  if (isMonth(l.bill_month)) {
    const c = byMonth.get(l.bill_month);
    current = {
      month: l.bill_month,
      label: monthLabel(l.bill_month),
      units: l.units_consumed ?? c?.units ?? null,
      bill: l.current_bill ?? c?.bill ?? null,
      payment: c?.payment ?? null,
      payment_date: c?.payment_date ?? null,
      status: c?.status ?? null,
    };
    byMonth.set(l.bill_month, current);
  }
  const all = [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
  const prev12 = current ? all.filter((p) => p.month < current!.month).slice(-12) : all.slice(-12);
  return { all, current, prev12 };
}

function extreme(points: Point[], dir: "max" | "min") {
  const withUnits = points.filter((p) => p.units !== null);
  if (!withUnits.length) return null;
  const best = withUnits.reduce((a, b) => (dir === "max" ? (b.units! > a.units! ? b : a) : b.units! < a.units! ? b : a));
  return {
    month: best.label,
    units: best.units,
    ties: withUnits.filter((p) => p !== best && p.units === best.units).map((p) => p.label),
  };
}

export function computeFacts(r: ExtractionResult) {
  const l = r.level1;
  const x = r.extras;
  const { all, current, prev12 } = buildHistory(r);
  const cu = l.units_consumed;
  const cm = isMonth(l.bill_month) ? l.bill_month : null;
  const find = (ym: string) => all.find((p) => p.month === ym) ?? null;

  // Period definitions used throughout.
  const periodNote = prev12.length
    ? `"Last 12 months" = the ${prev12.length} history month(s) before the current bill month: ${prev12[0].label} to ${prev12[prev12.length - 1].label}.${prev12.length < 12 ? " The bill shows fewer than 12 previous months." : ""}`
    : "The bill shows no monthly history.";

  // Q2 highest month
  const highest = {
    among_previous_12_months: extreme(prev12, "max"),
    including_current_month: extreme(current ? [...prev12, current] : prev12, "max"),
    current_month: current ? { month: current.label, units: current.units } : null,
  };
  const lowest = { among_previous_12_months: extreme(prev12, "min") };

  // Q3 FPA
  const fpaLines = x.fpa_lines.length
    ? x.fpa_lines
    : l.charges.filter((c) => c.type === "fpa").map((c) => ({ label: c.label, amount: c.amount, reference_month: null }));
  const fpa = {
    lines: fpaLines.map((f) => ({
      label: f.label,
      amount: f.amount,
      reference_month: isMonth(f.reference_month) ? monthLabel(f.reference_month) : null,
    })),
    total: fpaLines.length ? r2(fpaLines.reduce((a, f) => a + f.amount, 0)) : null,
    shown_on_bill: fpaLines.length > 0,
  };

  // Q4 late payment
  const late = {
    due_date: l.due_date,
    payable_within_due_date: l.payable_within_due_date,
    payable_after_due_date: l.payable_after_due_date,
    extra_if_paid_after_due_date:
      l.payable_after_due_date !== null && l.payable_within_due_date !== null
        ? r2(l.payable_after_due_date - l.payable_within_due_date)
        : null,
    tiers: x.late_payment,
  };

  // Q5 same month last year
  const lastYear = cm ? find(addMonths(cm, -12)) : null;
  const yoy =
    cm && lastYear && lastYear.units !== null && cu !== null
      ? {
          available: true,
          current_month: monthLabel(cm),
          current_units: cu,
          same_month_last_year: lastYear.label,
          last_year_units: lastYear.units,
          difference_units: r2(cu - lastYear.units),
          difference_pct: pct(cu - lastYear.units, Math.abs(lastYear.units)),
        }
      : { available: false, reason: cm ? `The bill's history does not show ${monthLabel(addMonths(cm, -12))}.` : "Bill month unknown." };

  // Q6 average
  const prevUnits = prev12.filter((p) => p.units !== null).map((p) => p.units!);
  const a12 = avg(prevUnits);
  const withCurrent = current && current.units !== null ? [...prevUnits, current.units] : prevUnits;
  const aIncl = avg(withCurrent);
  const average = {
    months_used: prevUnits.length,
    average_units_previous_months: a12 === null ? null : r1(a12),
    current_units: cu,
    current_minus_average: a12 !== null && cu !== null ? r1(cu - a12) : null,
    current_vs_average_pct: a12 !== null && cu !== null ? pct(cu - a12, Math.abs(a12)) : null,
    average_including_current_month: aIncl === null ? null : r1(aIncl),
    months_including_current: withCurrent.length,
  };

  // Q7 summer vs winter (within the latest 12 months including the current one)
  const window12 = current ? [...prev12, current].slice(-12) : prev12;
  const window13 = current ? [...prev12, current] : prev12; // fallback pool if a season month is only in the 13th month
  const season = (mm: string[]) => {
    const pts = mm.map((m) => {
      const inWin = [...window12].reverse().find((p) => p.month.endsWith(`-${m}`)) ??
        [...window13].reverse().find((p) => p.month.endsWith(`-${m}`));
      return { m, p: inWin ?? null };
    });
    const found = pts.filter((q) => q.p && q.p.units !== null).map((q) => ({ month: q.p!.label, units: q.p!.units! }));
    const missing = pts.filter((q) => !q.p || q.p.units === null).map((q) => MONTHS[Number(q.m) - 1]);
    const total = found.reduce((s, f) => s + f.units, 0);
    return { months: found, missing, total_units: found.length ? total : null, average_units: found.length ? r1(total / found.length) : null };
  };
  const summer = season(["06", "07", "08"]);
  const winter = season(["12", "01", "02"]);
  const seasonal = {
    summer_jun_aug: summer,
    winter_dec_feb: winter,
    difference_in_monthly_average:
      summer.average_units !== null && winter.average_units !== null ? r1(summer.average_units - winter.average_units) : null,
    difference_in_totals:
      summer.total_units !== null && winter.total_units !== null && !summer.missing.length && !winter.missing.length
        ? r1(summer.total_units - winter.total_units)
        : null,
  };

  // Q8 payments
  const payRows = prev12.filter((p) => p.bill !== null || p.payment !== null);
  const classify = (p: Point) => {
    if (p.bill !== null && p.bill <= 0) return "credit_no_payment_needed";
    if (p.payment === null || p.payment === 0) return "no_payment_shown";
    if (p.bill !== null && p.payment < p.bill - 1) return "partial";
    return "paid";
  };
  const payments = {
    months_with_payment_data: payRows.length,
    rows: payRows.map((p) => ({ month: p.label, billed: p.bill, paid: p.payment, payment_date: p.payment_date, status: classify(p) })),
    paid_in_full: payRows.filter((p) => classify(p) === "paid").length,
    partial: payRows.filter((p) => classify(p) === "partial").map((p) => p.label),
    no_payment_shown: payRows.filter((p) => classify(p) === "no_payment_shown").map((p) => p.label),
    credit_months: payRows.filter((p) => classify(p) === "credit_no_payment_needed").map((p) => p.label),
    note:
      payRows.length < 12
        ? `The bill prints payment details for only ${payRows.length} month(s), so payments for the other months cannot be checked from this bill.`
        : null,
    arrears_on_this_bill: l.arrears,
  };

  // Q9 three-month trend (the current month and the two before it)
  const last3 = (current ? [...prev12, current] : prev12).filter((p) => p.units !== null).slice(-3);
  const changes = last3.slice(1).map((p, i) => ({ from: last3[i].label, to: p.label, change_units: r2(p.units! - last3[i].units!) }));
  const trend = {
    interpretation: "the latest three billing months, ending with the current bill month",
    months: last3.map((p) => ({ month: p.label, units: p.units })),
    month_to_month_changes: changes,
    direction:
      changes.length < 2
        ? "insufficient data"
        : changes.every((c) => c.change_units > 0)
          ? "rising each month"
          : changes.every((c) => c.change_units < 0)
            ? "falling each month"
            : changes.every((c) => c.change_units === 0)
              ? "flat"
              : "mixed",
    overall_change_units: last3.length >= 2 ? r2(last3[last3.length - 1].units! - last3[0].units!) : null,
    overall_change_pct: last3.length >= 2 ? pct(last3[last3.length - 1].units! - last3[0].units!, Math.abs(last3[0].units!)) : null,
  };

  // Q10 forecast
  let forecast: Record<string, unknown> = { available: false };
  if (cm) {
    const next = addMonths(cm, 1);
    const sameNextLastYear = find(addMonths(next, -12));
    const ratio =
      yoy.available && "last_year_units" in yoy && yoy.last_year_units && cu !== null && yoy.last_year_units > 0 && cu > 0
        ? cu / yoy.last_year_units
        : null;
    const seasonalEst =
      sameNextLastYear?.units != null ? (ratio !== null ? sameNextLastYear.units * ratio : sameNextLastYear.units) : null;
    const last3avg = avg(last3.map((p) => p.units!));
    const primary = seasonalEst ?? last3avg ?? a12;
    forecast = {
      available: primary !== null,
      next_month: monthLabel(next),
      is_estimate: true,
      method_seasonal: sameNextLastYear?.units != null
        ? {
            description: ratio !== null
              ? `${sameNextLastYear.label} units (${sameNextLastYear.units}) × this year's change vs last year for ${monthLabel(cm)} (${cu} / ${"last_year_units" in yoy ? yoy.last_year_units : "?"} = ${r2(ratio)})`
              : `${sameNextLastYear.label} units (${sameNextLastYear.units}), same month last year`,
            estimate_units: Math.round(seasonalEst!),
          }
        : null,
      method_recent_average: last3avg !== null ? { description: "average of the latest 3 months", estimate_units: Math.round(last3avg) } : null,
      method_12_month_average: a12 !== null ? { description: "average of the previous 12 months", estimate_units: Math.round(a12) } : null,
      primary_estimate_units: primary === null ? null : Math.round(primary),
      primary_method: seasonalEst !== null ? "seasonal (same month last year, adjusted)" : last3avg !== null ? "latest 3-month average" : "12-month average",
    };
  }

  // Q11 set-aside
  const billed12 = prev12.filter((p) => p.bill !== null).map((p) => p.bill!);
  const rate = l.current_bill !== null && cu ? l.current_bill / cu : null;
  const setAside = {
    method_billed_average:
      billed12.length >= 6
        ? {
            months_used: billed12.length,
            average_monthly_bill: r2(avg(billed12)!),
            total_billed: r2(billed12.reduce((a, b) => a + b, 0)),
            note: billed12.some((b) => b < 0) ? "Some months are credits (negative), which lower the average." : null,
          }
        : null,
    method_units_times_rate:
      a12 !== null && rate !== null
        ? {
            is_estimate: true,
            description: `average monthly units over the previous ${prevUnits.length} months (${r1(a12)}) × this bill's overall cost per unit (current bill ${l.current_bill} / ${cu} units = PKR ${r2(rate)} per unit)`,
            estimate_monthly: Math.round(a12 * rate),
          }
        : null,
    billed_amounts_available_for_months: billed12.length,
  };

  // Q12 same units as last month
  const prevMonth = cm ? find(addMonths(cm, -1)) : null;
  const sameUnits = {
    effective_cost_per_unit: rate !== null ? r2(rate) : null,
    interpretation_this_bill:
      cu !== null && l.current_bill !== null
        ? {
            description: `If next month uses the same ${cu} units billed on this bill (${cm ? monthLabel(cm) : "current month"}), the new charges would be roughly this month's current bill, excluding arrears.`,
            estimate: l.current_bill,
          }
        : null,
    interpretation_previous_month:
      prevMonth?.units != null && rate !== null
        ? {
            description: `${prevMonth.label} used ${prevMonth.units} units; at this bill's PKR ${r2(rate)} per unit that is about`,
            estimate: Math.round(prevMonth.units * rate),
            actual_bill_that_month: prevMonth.bill,
          }
        : null,
    caveat: "Rough estimate: tariff slab rates, fuel adjustments and taxes can change month to month.",
  };

  const taxShare =
    l.total_taxes !== null && l.current_bill
      ? { total_taxes: l.total_taxes, current_bill: l.current_bill, taxes_pct_of_current_bill: pct(l.total_taxes, l.current_bill) }
      : null;

  return {
    bill: {
      provider: l.provider,
      bill_month: cm ? monthLabel(cm) : null,
      tariff: l.tariff,
      sanctioned_load_kw: l.sanctioned_load_kw,
      units_consumed: cu,
      current_bill: l.current_bill,
      arrears: l.arrears,
      payable_within_due_date: l.payable_within_due_date,
      payable_after_due_date: l.payable_after_due_date,
      due_date: l.due_date,
    },
    period_definition: periodNote,
    history: (current ? [...prev12, current] : prev12).map((p) => ({
      month: p.label,
      units: p.units,
      billed: p.bill,
      paid: p.payment,
      is_current_bill_month: p === current,
    })),
    net_metering: { ...x.net_metering, meter_rows: x.meters.length, negative_amounts_on_bill: (l.payable_within_due_date ?? 0) < 0 || all.some((p) => (p.units ?? 0) < 0 || (p.bill ?? 0) < 0) },
    highest_units: highest,
    lowest_units: lowest,
    fuel_adjustment: fpa,
    late_payment: late,
    same_month_last_year: yoy,
    average_units: average,
    summer_vs_winter: seasonal,
    payments,
    three_month_trend: trend,
    next_month_forecast: forecast,
    monthly_set_aside: setAside,
    same_units_bill_estimate: sameUnits,
    tax_share: taxShare,
    printed_percentages: x.printed_percentages,
    bill_notes: x.bill_notes,
  };
}

export type BillFacts = ReturnType<typeof computeFacts>;
