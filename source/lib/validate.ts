import type { ExtractionResult } from "./schema";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const TOL = 1.01; // bills round to the rupee

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const near = (a: number, b: number) => Math.abs(a - b) <= TOL;
const fmt = (n: number) => Number(n.toFixed(2)).toString();

/**
 * Cross-checks the extracted numbers against each other. Issues are hints for
 * a targeted re-read; they never cause values to be changed in code.
 */
export function validateExtraction(r: ExtractionResult): string[] {
  if (!r.readable) return [];
  const l = r.level1;
  const issues: string[] = [];

  for (const k of ["reading_date", "issue_date", "due_date"] as const) {
    const v = l[k];
    if (v !== null && !DATE.test(v)) issues.push(`${k} "${v}" is not in YYYY-MM-DD format.`);
  }
  if (l.bill_month !== null && !MONTH.test(l.bill_month)) issues.push(`bill_month "${l.bill_month}" is not YYYY-MM.`);
  if (l.issue_date && l.due_date && DATE.test(l.issue_date) && DATE.test(l.due_date) && l.due_date < l.issue_date) {
    issues.push(`due_date ${l.due_date} is before issue_date ${l.issue_date}.`);
  }
  for (const row of r.extras.history) {
    if (!MONTH.test(row.month)) issues.push(`history month "${row.month}" is not YYYY-MM.`);
  }

  const singleMeter = r.extras.meters.length <= 1 && !r.extras.net_metering.is_net_metered;
  const mf = r.extras.meters[0]?.multiplier ?? 1;
  if (singleMeter && l.previous_reading !== null && l.current_reading !== null && l.units_consumed !== null) {
    const diff = (l.current_reading - l.previous_reading) * (mf || 1);
    if (!near(diff, l.units_consumed)) {
      issues.push(
        `current_reading (${l.current_reading}) - previous_reading (${l.previous_reading}) = ${fmt(diff)} but units_consumed is ${l.units_consumed}. Re-read the meter readings and units.`,
      );
    }
  }

  if (l.charges.length > 1 && l.total_charges !== null) {
    const s = sum(l.charges.map((c) => c.amount));
    if (!near(s, l.total_charges)) {
      issues.push(
        `Charge lines sum to ${fmt(s)} but total_charges is ${l.total_charges}. Check for a missed, extra or misread charge line, or whether a listed line belongs outside the charges section.`,
      );
    }
  }
  if (l.taxes.length > 0 && l.total_taxes !== null) {
    const s = sum(l.taxes.map((t) => t.amount));
    if (!near(s, l.total_taxes)) {
      issues.push(`Tax lines sum to ${fmt(s)} but total_taxes is ${l.total_taxes}. Check for a missed or misread tax line.`);
    }
  }
  if (l.total_charges !== null && l.total_taxes !== null && l.current_bill !== null) {
    const s = l.total_charges + l.total_taxes;
    if (!near(s, l.current_bill)) {
      issues.push(
        `total_charges (${l.total_charges}) + total_taxes (${l.total_taxes}) = ${fmt(s)} but current_bill is ${l.current_bill}. Re-check these three values.`,
      );
    }
  }
  if (l.current_bill !== null && l.payable_within_due_date !== null) {
    const s = l.current_bill + (l.arrears ?? 0);
    if (!near(s, l.payable_within_due_date)) {
      issues.push(
        `current_bill (${l.current_bill}) + arrears (${l.arrears ?? "null"}) = ${fmt(s)} but payable_within_due_date is ${l.payable_within_due_date}. Re-check current bill, arrears and payable amount (and their signs).`,
      );
    }
  }
  if (
    l.payable_within_due_date !== null &&
    l.payable_after_due_date !== null &&
    l.payable_within_due_date > 0 &&
    l.payable_after_due_date < l.payable_within_due_date
  ) {
    issues.push(
      `payable_after_due_date (${l.payable_after_due_date}) is lower than payable_within_due_date (${l.payable_within_due_date}). It should be the highest late amount.`,
    );
  }
  return issues;
}
