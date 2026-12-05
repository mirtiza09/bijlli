// Offline checks for the pure logic (no API calls): calculator, facts, CSV, preprocessing.
import fs from "node:fs";
import assert from "node:assert/strict";
import { isRealAnswer } from "../lib/answer";
import { calculate } from "../lib/calculator";
import { computeFacts } from "../lib/facts";
import { parseCsv, toCsv } from "../lib/csv";
import { isIdNumber, labelGapBoxes, modelBoxes, redactionBoxes, ruleWords } from "../lib/pii";
import type { OcrLine } from "../lib/ocr";
import { prepareBillImages } from "../lib/preprocess";
import { validateExtraction } from "../lib/validate";
import type { ExtractionResult } from "../lib/schema";

assert.equal(calculate("round((151 - 156.2) / 156.2 * 100, 1)"), -3.3);
assert.equal(calculate("sum(1,2,3) * -2 + 1,000"), 988);
assert.throws(() => calculate("process.exit()"));

// Facts on a synthetic KE-like bill (values from training bill KESC_0008)
const units = [141, 138, 197, 239, 203, 176, 173, 187, 124, 96, 88, 115, 151];
const months = ["2025-04","2025-05","2025-06","2025-07","2025-08","2025-09","2025-10","2025-11","2025-12","2026-01","2026-02","2026-03","2026-04"];
const r = {
  readable: true, unreadable_reason: null, uncertain_fields: [],
  level1: { provider: "KE", tariff: "A1-R", sanctioned_load_kw: 3, bill_month: "2026-04", reading_date: "2026-04-03", issue_date: "2026-04-07", due_date: "2026-04-21",
    previous_reading: 8819, current_reading: 8970, units_consumed: 151,
    charges: [{label:"Fixed Charges",type:"fixed",amount:900},{label:"Variable Upto 100 Units",type:"energy",amount:1054},{label:"Variable Upto 200 Units",type:"energy",amount:663.51},{label:"Uniform Quarterly Adjustment",type:"quarterly_adjustment",amount:52.91},{label:"FCA :Feb-26",type:"fpa",amount:125.27},{label:"Additional Surcharge (PHL)",type:"surcharge",amount:64.93}],
    total_charges: 2860.62, taxes: [{label:"Electricity Duty",type:"electricity_duty",amount:29.41},{label:"Sales Tax",type:"gst",amount:520.21},{label:"MUCT (KMC)",type:"municipal_tax",amount:20}],
    total_taxes: 569.62, current_bill: 3430.24, arrears: -0.53, payable_within_due_date: 3430, payable_after_due_date: 3716 },
  extras: { history: months.map((m, i) => ({ month: m, units: units[i], bill_amount: m === "2026-03" ? 2577.31 : m === "2026-02" ? 2782.51 : m === "2026-01" ? 2780.55 : null, payment: m === "2026-03" ? 2577 : m === "2026-02" ? 2783 : m === "2026-01" ? 2780 : null, payment_date: null, status: null })),
    meters: [{label:"Energy",multiplier:1,previous_reading:8819,current_reading:8970,units:151}],
    net_metering: { is_net_metered: false, evidence: "single energy meter" },
    fpa_lines: [{label:"FCA :Feb-26",amount:125.27,reference_month:"2026-02"}],
    late_payment: [], printed_percentages: [], bill_notes: [] },
} as ExtractionResult;

assert.deepEqual(validateExtraction(r), []);
const f = computeFacts(r);
assert.equal(f.highest_units.among_previous_12_months?.units, 239);
assert.equal(f.highest_units.among_previous_12_months?.month, "July 2025");
assert.equal(f.same_month_last_year.available, true);
assert.equal((f.same_month_last_year as { difference_units: number }).difference_units, 10);
assert.equal(f.average_units.months_used, 12);
assert.equal(f.average_units.average_units_previous_months, 156.4); // 1877/12
assert.equal(f.summer_vs_winter.summer_jun_aug.average_units, 213);
assert.equal(f.summer_vs_winter.winter_dec_feb.average_units, 102.7);
assert.equal(f.payments.months_with_payment_data, 3);
assert.equal(f.three_month_trend.direction, "rising each month");
assert.equal(f.tax_share?.taxes_pct_of_current_bill, 16.6);
console.log("facts:", JSON.stringify(f.next_month_forecast));

// CSV round trip keeps order and doubles quotes
const tpl = fs.readFileSync("../test/csv/level1.csv", "utf8");
const p = parseCsv(tpl);
const out = toCsv(p.fields, p.rows.map((row) => ({ ...row, json: JSON.stringify({ a: "x,y" }) })));
assert.ok(out.startsWith('bill_id,json\r\nIESCO_0002,"{""a"":""x,y""}"\r\n'));
assert.equal(parseCsv(out).rows.length, 10);

// Preprocessing works on every bill image
for (const dir of ["../train/bills", "../test/bills"]) {
  for (const n of fs.readdirSync(dir).filter((f) => /.(png|jpe?g|webp)$/i.test(f))) {
    const imgs = await prepareBillImages(fs.readFileSync(`${dir}/${n}`));
    assert.equal(imgs.length, 3);
    console.log(n, imgs.map((i) => `${i.width}x${i.height}`).join(" | "));
  }
}
await assert.rejects(prepareBillImages(Buffer.from("not an image")));

// Redaction boxes: padded, scaled to 0–1, malformed and page-sized boxes dropped
const boxes = modelBoxes([{ box: [100, 200, 300, 230] }, { box: [0, 0, 1000, 1000] }, { box: [1, 2, 3] }, { box: [500, 500, 500, 500] }], 1000, 1000);
assert.equal(boxes.length, 1);
assert.deepEqual(boxes[0], { x: 0.088, y: 0.188, w: 0.224, h: 0.054 });

// PII rules: identifiers yes; amounts, decimals, readings and dates no
for (const t of ["04111411234567U", "1234567", "42201-1234567-1", "SB123456", "0300-1234567"]) assert.ok(isIdNumber(t), t);
for (const t of ["33,567", "1,234,567", "7,620.53", "77163.00", "10094", "23-Sep-26", "09-Sep-2026", "24-Sep-26-26-Sep-26", "A-1a(01)", "2026"]) assert.ok(!isIdNumber(t), t);
const line = (id: number, text: string): OcrLine => {
  const words = text.split(" ").map((w, i) => ({ text: w, box: { x0: i * 0.1, y0: id * 0.02, x1: i * 0.1 + 0.08, y1: id * 0.02 + 0.01 } }));
  return { id, text, box: { x0: 0, y0: id * 0.02, x1: 1, y1: id * 0.02 + 0.01 }, words };
};
assert.deepEqual([...ruleWords(line(1, "Reference No: 04 11141 1234567 U"))].sort(), [2, 3, 4, 5]);
assert.deepEqual([...ruleWords(line(2, "Units 428 Amount 33,567.44"))], []);
assert.deepEqual([...ruleWords(line(3, "Name: JOHN DOE"))].sort(), [1, 2]);
assert.deepEqual([...ruleWords(line(6, "Energy Off Peak 4410 4782 372 1"))], [], "meter readings stay");
assert.deepEqual([...ruleWords(line(7, "The inclusion of consumer name and address"))], [], "prose stays");
// A model pick is matched to OCR words; text that cannot be matched hides the whole line
const picked = redactionBoxes([line(4, "Bill Month: Sep-26 JOHN DOE"), line(5, "HOUSE 12 STREET 4")], [{ line: 4, text: "JOHN DOE" }, { line: 5, text: "??" }]);
assert.equal(picked.length, 2);
assert.ok(picked[0].x > 0.25, "pick starts at the name, not the label");
assert.ok(picked[1].x <= 0.01 && picked[1].w > 0.35, "unmatched pick hides the whole line");
// A number split by OCR: the short tail right next to a flagged piece is covered too
const tight: OcrLine = {
  id: 8,
  text: "Paid 04001234567 6709 at 33,567",
  box: { x0: 0, y0: 0.5, x1: 1, y1: 0.51 },
  words: [
    { text: "Paid", box: { x0: 0.0, y0: 0.5, x1: 0.05, y1: 0.51 } },
    { text: "04001234567", box: { x0: 0.1, y0: 0.5, x1: 0.3, y1: 0.51 } },
    { text: "6709", box: { x0: 0.305, y0: 0.5, x1: 0.36, y1: 0.51 } },
    { text: "at", box: { x0: 0.5, y0: 0.5, x1: 0.52, y1: 0.51 } },
    { text: "33,567", box: { x0: 0.525, y0: 0.5, x1: 0.6, y1: 0.51 } },
  ],
};
const split = redactionBoxes([tight], []);
assert.equal(split.length, 1);
assert.ok(split[0].x + split[0].w >= 0.36 && split[0].x + split[0].w < 0.5, "tail covered, amount left alone");
// A label whose value OCR missed: the empty stretch after it is blacked out, up to the next word read
const missed: OcrLine = {
  id: 9,
  text: "Account Number 24-Jul-26",
  box: { x0: 0.03, y0: 0.6, x1: 0.95, y1: 0.61 },
  words: [
    { text: "Account", box: { x0: 0.03, y0: 0.6, x1: 0.11, y1: 0.61 } },
    { text: "Number", box: { x0: 0.12, y0: 0.6, x1: 0.2, y1: 0.61 } },
    { text: "24-Jul-26", box: { x0: 0.71, y0: 0.6, x1: 0.8, y1: 0.61 } },
  ],
};
const gaps = labelGapBoxes([missed, line(10, "Units 428 Amount 33,567.44")]);
assert.equal(gaps.length, 1);
assert.ok(gaps[0].x > 0.2 && gaps[0].x + gaps[0].w < 0.71 && gaps[0].w > 0.35, "gap after the label covered, the date left alone");
assert.deepEqual([...ruleWords(missed)], [], "a far-off word is not taken as the label's value");
// Stub answers from a batch call count as missing, so the question is asked again
for (const t of ["placeholder", "", "  ", "TBD", "N/A", "...", "Answer here"]) assert.ok(!isRealAnswer(t), t);
assert.ok(isRealAnswer("Yes. April 2026 was 286 units against 214 units in April 2025."));
console.log("selftest OK");
