import { z } from "zod";

/**
 * Schemas for what the vision model returns.
 *
 * `level1` mirrors the challenge's Level 1 JSON exactly, except that charge and
 * tax lines also carry the printed `label` (used by the app and the Q&A step;
 * stripped by `toLevel1Json` before writing level1.csv).
 *
 * `extras` holds bill facts the Level 2 questions need (history table, FPA
 * month, late-payment tiers, net-metering evidence). Personal identifiers are
 * never requested.
 */

const num = z.number().nullable();
const str = z.string().nullable();

export const ChargeType = z.enum([
  "energy",
  "fixed",
  "fpa",
  "quarterly_adjustment",
  "surcharge",
  "meter_rent",
  "subsidy",
  "other",
]);

export const TaxType = z.enum([
  "gst",
  "electricity_duty",
  "income_tax",
  "municipal_tax",
  "other_tax",
]);

export const ChargeLine = z.object({
  label: z.string().describe("Line label as printed, translated to English if in Urdu"),
  type: ChargeType,
  amount: z.number(),
});

export const TaxLine = z.object({
  label: z.string().describe("Line label as printed, translated to English if in Urdu"),
  type: TaxType,
  amount: z.number(),
});

export const Level1WithLabels = z.object({
  provider: z.enum(["KE", "LESCO", "IESCO"]),
  tariff: str,
  sanctioned_load_kw: num,
  bill_month: str.describe("YYYY-MM"),
  reading_date: str.describe("YYYY-MM-DD"),
  issue_date: str.describe("YYYY-MM-DD"),
  due_date: str.describe("YYYY-MM-DD"),
  previous_reading: num,
  current_reading: num,
  units_consumed: num,
  charges: z.array(ChargeLine),
  total_charges: num,
  taxes: z.array(TaxLine),
  total_taxes: num,
  current_bill: num,
  arrears: num,
  payable_within_due_date: num,
  payable_after_due_date: num,
});

export const HistoryRow = z.object({
  month: z.string().describe("YYYY-MM"),
  units: num,
  bill_amount: num,
  payment: num,
  payment_date: str.describe("YYYY-MM-DD if printed"),
  status: str.describe("Status code if printed, e.g. EX"),
});

export const MeterRow = z.object({
  label: str.describe("Row label if printed, e.g. Energy, Import, Export, Off-peak"),
  multiplier: num,
  previous_reading: num,
  current_reading: num,
  units: num,
});

export const FpaLine = z.object({
  label: z.string(),
  amount: z.number(),
  reference_month: str.describe("YYYY-MM of the fuel adjustment if printed anywhere on the bill"),
});

export const LatePaymentTier = z.object({
  label: z.string().describe("e.g. 'Late Payment Surcharge (5%)' or 'L.P Surcharge'"),
  window: str.describe("When it applies as printed, e.g. 'Till 22-Apr - 24-Apr' or 'After 12-Oct-26'"),
  surcharge_amount: num,
  payable_amount: num,
});

export const Extras = z.object({
  history: z.array(HistoryRow).describe("Every month in the bill's usage/billing history, oldest first"),
  meters: z.array(MeterRow),
  net_metering: z.object({
    is_net_metered: z.boolean(),
    evidence: z.string(),
  }),
  fpa_lines: z.array(FpaLine),
  late_payment: z.array(LatePaymentTier),
  printed_percentages: z.array(z.object({ label: z.string(), percent: z.number() })),
  bill_notes: z
    .array(z.string())
    .describe("Non-personal notices on the bill (message board, Urdu notes) translated to English"),
});

export const ExtractionResult = z.object({
  readable: z.boolean().describe("false if the image is not an electricity bill or cannot be read"),
  unreadable_reason: str,
  level1: Level1WithLabels,
  extras: Extras,
  uncertain_fields: z.array(z.string()).describe("Level 1 field names you could not read with confidence"),
});

export type ExtractionResult = z.infer<typeof ExtractionResult>;
export type Level1WithLabels = z.infer<typeof Level1WithLabels>;
export type ExtrasT = z.infer<typeof Extras>;

/** Stored per bill: model output plus validation notes. */
export interface BillRecord {
  bill_id: string;
  extraction: ExtractionResult;
  validation: { issues: string[]; attempts: number };
  model: string;
}

/** Level 1 JSON exactly in the challenge's field order, without labels. */
export function toLevel1Json(l: Level1WithLabels) {
  return {
    provider: l.provider,
    tariff: l.tariff,
    sanctioned_load_kw: l.sanctioned_load_kw,
    bill_month: l.bill_month,
    reading_date: l.reading_date,
    issue_date: l.issue_date,
    due_date: l.due_date,
    previous_reading: l.previous_reading,
    current_reading: l.current_reading,
    units_consumed: l.units_consumed,
    charges: l.charges.map((c) => ({ type: c.type, amount: c.amount })),
    total_charges: l.total_charges,
    taxes: l.taxes.map((t) => ({ type: t.type, amount: t.amount })),
    total_taxes: l.total_taxes,
    current_bill: l.current_bill,
    arrears: l.arrears,
    payable_within_due_date: l.payable_within_due_date,
    payable_after_due_date: l.payable_after_due_date,
  };
}
