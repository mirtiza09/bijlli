import Papa from "papaparse";

/**
 * CSV helpers shared by the CLI and the app's batch page. Templates are read
 * as-is and written back with the same columns, row order and CRLF line
 * endings; only the json / answer cells are filled. Quoting is left to
 * papaparse (quotes doubled inside cells).
 */

export type Row = Record<string, string>;

export function parseCsv(text: string): { fields: string[]; rows: Row[] } {
  const res = Papa.parse<Row>(text.replace(/^﻿/, ""), { header: true, skipEmptyLines: true });
  if (res.errors.length) throw new Error(`CSV parse error: ${res.errors[0].message} (row ${res.errors[0].row})`);
  return { fields: res.meta.fields ?? [], rows: res.data };
}

export function toCsv(fields: string[], rows: Row[]): string {
  return Papa.unparse({ fields, data: rows.map((r) => fields.map((f) => r[f] ?? "")) }, { newline: "\r\n" }) + "\r\n";
}

export function requireColumns(fields: string[], needed: string[], name: string) {
  const missing = needed.filter((c) => !fields.includes(c));
  if (missing.length) throw new Error(`${name} is missing column(s): ${missing.join(", ")}`);
}

/** The 12 standard questions (used by the app when no level2 template is supplied). */
export const DEFAULT_QUESTIONS = [
  { question_id: "Q1", question: "Is this a net-metered (solar) connection or a standard connection? How did you tell?" },
  { question_id: "Q2", question: "Which month in the last 12 months had the highest units consumed?" },
  { question_id: "Q3", question: "How much fuel adjustment am I being charged (shown as FPA or FCA on the bill), and for which month?" },
  { question_id: "Q4", question: "If I don't pay on time, what late payment surcharges will be added?" },
  { question_id: "Q5", question: "Am I consuming more units than in the same month last year?" },
  { question_id: "Q6", question: "What are my average monthly units consumed, and how does this month compare?" },
  { question_id: "Q7", question: "How many more units do I consume in summer (June-August) than in winter (December-February)?" },
  { question_id: "Q8", question: "Looking at the payments for the 12 months shown on the bill, have I been paying every bill?" },
  { question_id: "Q9", question: "Have my units consumed gone up or down over the last 3 months?" },
  { question_id: "Q10", question: "Based on the 12 months trend, how many units should I expect to consume next month?" },
  { question_id: "Q11", question: "If I wanted to spread my electricity cost evenly across the year, how much should I set aside each month?" },
  { question_id: "Q12", question: "If I consume the same units as last month, what would my bill be roughly?" },
];
