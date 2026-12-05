"use client";

import {
  RiErrorWarningLine,
} from "@remixicon/react";
import type { ReactNode } from "react";
import { KpiGrid, type Kpi } from "./dashboard/kpi";
import { Accordion, AccordionItem } from "@/components/base/accordion/accordion";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { Tab, TabList, TabPanel, Tabs } from "@/components/base/tabs/tabs";
import { toast } from "@/components/base/toast/toast";
import { formatDate, num, pkr } from "@/lib/client";
import type { BillFacts } from "@/lib/facts";
import { toLevel1Json, type BillRecord } from "@/lib/schema";
import { useModel } from "./model-context";
import { UsageChartCard } from "./usage-chart-card";

/** Plain-English meaning of each line type (general definitions, not tariff rates). */
const LINE_EXPLANATIONS: Record<string, string> = {
  energy: "The cost of the electricity units you used, charged per unit. Many bills split this into slabs, where the per-unit rate changes after a number of units.",
  fixed: "A fixed monthly amount that depends on your connection and sanctioned load, not on how many units you used.",
  fpa: "Fuel price adjustment (FPA/FCA): a later correction for the actual cost of fuel used to generate electricity in an earlier month, charged per unit.",
  quarterly_adjustment: "Quarterly tariff adjustment (QTA): a periodic correction to the base tariff, charged per unit.",
  surcharge: "An extra per-unit charge added on top of the tariff, such as the PHL (debt servicing) surcharge.",
  meter_rent: "Rent for the meter or service equipment.",
  subsidy: "Government relief deducted from your bill (shown as a negative amount).",
  other: "Another charge printed in the charges section of the bill.",
  gst: "General sales tax charged on the electricity charges.",
  electricity_duty: "A provincial duty charged on electricity consumption.",
  income_tax: "Advance income tax collected through the electricity bill.",
  municipal_tax: "A local or municipal charge collected through the bill, such as KE's MUCT (KMC).",
  other_tax: "Another tax or government levy, such as extra tax, further tax or the TV fee.",
};

const TYPE_LABEL: Record<string, string> = {
  energy: "Energy",
  fixed: "Fixed",
  fpa: "Fuel adjustment",
  quarterly_adjustment: "Quarterly adjustment",
  surcharge: "Surcharge",
  meter_rent: "Meter rent",
  subsidy: "Subsidy",
  other: "Other",
  gst: "Sales tax (GST)",
  electricity_duty: "Electricity duty",
  income_tax: "Income tax",
  municipal_tax: "Municipal tax",
  other_tax: "Other tax",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl bg-background-secondary-default px-3 py-2.5">
      <dt className="text-body-2-medium text-text-tertiary">{label}</dt>
      <dd className="text-body-medium text-text-primary tabular-nums">{children}</dd>
    </div>
  );
}

function LinesTable({
  label,
  lines,
  total,
  totalLabel,
}: {
  label: string;
  lines: { label: string; type: string; amount: number }[];
  total: number | null;
  totalLabel: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-headline-medium text-text-primary">{label}</h3>
      {lines.length === 0 ? (
        <p className="text-body-regular text-text-secondary">
          {total !== null ? "The bill prints only a combined amount, with no line-by-line breakdown." : "No lines printed."}
        </p>
      ) : (
        <Table aria-label={label} size="sm">
          <TableHeader>
            <TableColumn isRowHeader>Line on bill</TableColumn>
            <TableColumn>Type</TableColumn>
            <TableColumn className="text-end!">Amount</TableColumn>
          </TableHeader>
          <TableBody>
            {lines.map((l, i) => (
              <TableRow key={`${l.label}-${i}`} id={`${l.label}-${i}`}>
                <TableCell>{l.label}</TableCell>
                <TableCell>
                  <Chip color={l.type === "subsidy" ? "lime" : "soft"}>{TYPE_LABEL[l.type] ?? l.type}</Chip>
                </TableCell>
                <TableCell className="text-end tabular-nums">{pkr(l.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <div className="flex items-center justify-between rounded-xl bg-background-secondary-default px-3 py-2">
        <span className="text-body-medium text-text-secondary">{totalLabel} (printed)</span>
        <span className="text-body-medium text-text-primary tabular-nums">{pkr(total)}</span>
      </div>
    </div>
  );
}

export function BillDetails({ record, facts }: { record: BillRecord; facts: BillFacts }) {
  const l = record.extraction.level1;
  const x = record.extraction.extras;
  const avg = facts.average_units.average_units_previous_months;
  const unitsDelta = facts.average_units.current_vs_average_pct;
  const lateExtra = facts.late_payment.extra_if_paid_after_due_date;
  const { labelFor } = useModel();

  const stats: Kpi[] = [
    {
      label: "Payable by due date",
      value: pkr(l.payable_within_due_date),
      delta: l.payable_after_due_date !== null ? `After: ${pkr(l.payable_after_due_date)}` : "No late amount",
      deltaColor: lateExtra && lateExtra > 0 ? "rose" : "neutral",
    },
    {
      label: "Due date",
      value: formatDate(l.due_date),
      delta: lateExtra && lateExtra > 0 ? `+${pkr(lateExtra)} if late` : `Issued ${formatDate(l.issue_date)}`,
      deltaColor: lateExtra && lateExtra > 0 ? "rose" : "neutral",
    },
    {
      label: "Units consumed",
      value: num(l.units_consumed),
      delta: unitsDelta !== null ? `${unitsDelta > 0 ? "+" : ""}${unitsDelta}% vs avg` : "No history",
      deltaColor: unitsDelta === null ? "neutral" : unitsDelta > 0 ? "rose" : "lime",
    },
    {
      label: "Current bill",
      value: pkr(l.current_bill),
      delta: `Arrears ${pkr(l.arrears)}`,
      deltaColor: (l.arrears ?? 0) > 0 ? "rose" : "neutral",
    },
  ];

  const chart = facts.history
    .filter((h) => h.units !== null)
    .map((h) => {
      const [m, y] = h.month.split(" ");
      return { label: `${m.slice(0, 3)} ${y.slice(2)}`, fullLabel: h.month, units: h.units!, isCurrent: h.is_current_bill_month };
    });
  const json = JSON.stringify(toLevel1Json(l), null, 2);
  const lineTypes = [...new Set([...l.charges.map((c) => c.type), ...l.taxes.map((t) => t.type)])];

  return (
    <div className="flex flex-col gap-5">
      {record.validation.issues.length > 0 && (
        <div className="flex gap-2 rounded-xl border border-border-button-default bg-background-secondary-default p-3">
          <RiErrorWarningLine className="mt-0.5 size-5 shrink-0 text-foreground-icon-secondary" aria-hidden />
          <div className="flex flex-col gap-1">
            <p className="text-body-medium text-text-primary">Some printed totals don&apos;t add up exactly</p>
            <p className="text-body-2-regular text-text-secondary">
              Amounts are shown exactly as printed. Bills sometimes include lines outside the main sections (installments, deferred
              amounts), so compare with the bill image if something looks off.
            </p>
            <details className="text-body-2-regular text-text-tertiary">
              <summary className="cursor-pointer text-body-2-medium text-text-secondary">Technical details</summary>
              <ul className="mt-1 list-disc ps-4">
                {record.validation.issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </details>
          </div>
        </div>
      )}

      <KpiGrid items={stats} columns={2} />

      <p className="text-body-2-regular text-text-tertiary">
        Read by {labelFor(record.model)}
      </p>

      <Tabs defaultSelectedKey="details">
        <TabList aria-label="Bill sections">
          <Tab id="details">Details</Tab>
          <Tab id="charges">Charges &amp; taxes</Tab>
          <Tab id="history">Usage history</Tab>
          <Tab id="json">JSON</Tab>
        </TabList>

        <TabPanel id="details" className="pt-4">
          <dl className="grid grid-cols-2 gap-2 md:grid-cols-3">
            <Field label="Provider">{l.provider}</Field>
            <Field label="Tariff">{l.tariff ?? "—"}</Field>
            <Field label="Sanctioned load">{l.sanctioned_load_kw !== null ? `${l.sanctioned_load_kw} kW` : "—"}</Field>
            <Field label="Bill month">{formatDate(l.bill_month)}</Field>
            <Field label="Reading date">{formatDate(l.reading_date)}</Field>
            <Field label="Issue date">{formatDate(l.issue_date)}</Field>
            <Field label="Due date">{formatDate(l.due_date)}</Field>
            <Field label="Previous reading">{num(l.previous_reading)}</Field>
            <Field label="Current reading">{num(l.current_reading)}</Field>
            <Field label="Units consumed">{num(l.units_consumed)}</Field>
            <Field label="Total charges">{pkr(l.total_charges)}</Field>
            <Field label="Total taxes">{pkr(l.total_taxes)}</Field>
            <Field label="Current bill">{pkr(l.current_bill)}</Field>
            <Field label="Arrears">{pkr(l.arrears)}</Field>
            <Field label="Payable within due date">{pkr(l.payable_within_due_date)}</Field>
            <Field label="Payable after due date">{pkr(l.payable_after_due_date)}</Field>
            <Field label="Connection">{x.net_metering.is_net_metered ? "Net-metered" : "Standard"}</Field>
            <Field label="FPA / FCA">
              {facts.fuel_adjustment.lines.length
                ? facts.fuel_adjustment.lines.map((f) => `${pkr(f.amount)}${f.reference_month ? ` (${f.reference_month})` : ""}`).join(", ")
                : "—"}
            </Field>
          </dl>
          {x.meters.length > 1 && (
            <div className="mt-4">
              <Table aria-label="Meter readings" size="sm">
                <TableHeader>
                  <TableColumn isRowHeader>Meter row</TableColumn>
                  <TableColumn className="text-end!">Previous</TableColumn>
                  <TableColumn className="text-end!">Current</TableColumn>
                  <TableColumn className="text-end!">Units</TableColumn>
                </TableHeader>
                <TableBody>
                  {x.meters.map((m, i) => (
                    <TableRow key={i} id={String(i)}>
                      <TableCell>{m.label ?? `Row ${i + 1}`}</TableCell>
                      <TableCell className="text-end tabular-nums">{num(m.previous_reading)}</TableCell>
                      <TableCell className="text-end tabular-nums">{num(m.current_reading)}</TableCell>
                      <TableCell className="text-end tabular-nums">{num(m.units)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabPanel>

        <TabPanel id="charges" className="flex flex-col gap-6 pt-4">
          <LinesTable label="Charges" lines={l.charges} total={l.total_charges} totalLabel="Charges subtotal" />
          <LinesTable label="Taxes and duties" lines={l.taxes} total={l.total_taxes} totalLabel="Taxes subtotal" />
          {lineTypes.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-headline-medium text-text-primary">What these lines mean</h3>
              <Accordion variant="contained">
                {lineTypes.map((t) => (
                  <AccordionItem key={t} id={t} title={TYPE_LABEL[t] ?? t}>
                    <p className="text-body-regular text-text-secondary">{LINE_EXPLANATIONS[t]}</p>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          )}
        </TabPanel>

        <TabPanel id="history" className="flex flex-col gap-4 pt-4">
          {chart.length ? (
            <UsageChartCard data={chart} average={avg} />
          ) : (
            <p className="text-body-regular text-text-secondary">This bill doesn&apos;t print a usage history.</p>
          )}
          {facts.history.length > 0 && (
            <Table aria-label="Monthly history" size="sm">
              <TableHeader>
                <TableColumn isRowHeader>Month</TableColumn>
                <TableColumn className="text-end!">Units</TableColumn>
                <TableColumn className="text-end!">Billed</TableColumn>
                <TableColumn className="text-end!">Paid</TableColumn>
              </TableHeader>
              <TableBody>
                {facts.history.map((h) => (
                  <TableRow key={h.month} id={h.month}>
                    <TableCell>
                      {h.month}
                      {h.is_current_bill_month && (
                        <Chip color="blue" className="ms-2">
                          This bill
                        </Chip>
                      )}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">{num(h.units)}</TableCell>
                    <TableCell className="text-end tabular-nums">{pkr(h.billed)}</TableCell>
                    <TableCell className="text-end tabular-nums">{pkr(h.paid)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabPanel>

        <TabPanel id="json" className="flex flex-col gap-2 pt-4">
          <div className="flex items-center justify-between">
            <p className="text-body-regular text-text-secondary">Level 1 JSON, exactly as written to level1.csv.</p>
            <Button
              variant="secondary"
              size="small"
              onClick={async () => {
                await navigator.clipboard.writeText(JSON.stringify(toLevel1Json(l)));
                toast("Copied JSON", { status: "success" });
              }}
            >
              Copy
            </Button>
          </div>
          <pre className="max-h-[480px] overflow-auto rounded-xl bg-background-secondary-default p-3 text-caption-1-medium text-text-primary">
            {json}
          </pre>
        </TabPanel>
      </Tabs>
    </div>
  );
}
