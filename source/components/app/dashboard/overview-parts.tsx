"use client";

import {
  RiBarChartBoxLine,
  RiChat3Line,
  RiFlashlightLine,
  RiLightbulbFlashLine,
  RiShieldCheckLine,
} from "@remixicon/react";
import { useState } from "react";
import { KpiGrid, type Kpi } from "./kpi";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Modal, ModalBody, ModalHeader } from "@/components/base/modal/modal";
import { getBill, useBillImage, useStorageMode } from "@/lib/bill-store";
import { formatDate, num, pkr } from "@/lib/client";
import { useConnectionNames } from "@/lib/connection-names";
import { computeFacts } from "@/lib/facts";
import { billTitle, connectionLabel, type DashboardSummary } from "@/lib/dashboard";
import { peerText, type PeerStats } from "@/lib/peers";
import { BillDetails } from "../bill-details";
import { useChat } from "../chat-state";

const pctChange = (cur: number | null, prev: number | null) =>
  cur !== null && prev !== null && prev !== 0 ? Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10 : null;
const deltaOf = (p: number | null): Pick<Kpi, "delta" | "deltaColor"> =>
  p === null ? { delta: "—", deltaColor: "neutral" } : { delta: `${p > 0 ? "+" : ""}${p}%`, deltaColor: p > 0 ? "rose" : p < 0 ? "lime" : "neutral" };

/* ------------------------------------------- KPIs ------------------------------------------- */

export function KpiRow({ s, peers }: { s: DashboardSummary; peers?: PeerStats | null }) {
  const days = s.payable.daysLeft;
  const peer = (value: number | null, p: number | null, f: (n: number) => string) => (peers ? peerText(peers, value, p, f) : null);
  const stats: Kpi[] = [
    {
      label: "Amount due",
      value: s.payable.within !== null ? pkr(s.payable.within, 0) : "—",
      delta: days === null ? "—" : days < 0 ? "Past due" : days === 0 ? "Today" : `${days} day${days === 1 ? "" : "s"} left`,
      deltaColor: days !== null && days >= 0 && days <= 3 ? "rose" : "neutral",
      caption: s.payable.nextDue ? `Due ${formatDate(s.payable.nextDue)}` : "No due date",
      hint: "What the latest bill asks you to pay by its due date (summed across connections). Paying late raises it to the 'after due date' amount.",
      peer: peer(s.payable.within, peers?.amountDue ?? null, (n) => `PKR ${Math.round(n).toLocaleString("en-US")}`),
    },
    {
      label: "Units this month",
      value: s.latestUnits !== null ? `${num(s.latestUnits)} kWh` : "—",
      ...deltaOf(s.unitsYoY),
      caption: "vs same month last year",
      hint: "Units on the latest bill compared with the same month a year earlier, from the bill's history table. Up is shown in red.",
      peer: peer(s.latestUnits, peers?.latestUnits ?? null, (n) => `${num(Math.round(n))} kWh`),
    },
    {
      label: "Average monthly bill",
      value: s.avgBill !== null ? pkr(s.avgBill, 0) : "—",
      ...deltaOf(pctChange(s.avgBill, s.avgBillPrev)),
      caption: `Last ${s.billedMonths} billed month${s.billedMonths === 1 ? "" : "s"}`,
      hint: "Average billed amount over the latest 12 months the bills show. The change compares it with the 12 months before, when known.",
      peer: peer(s.avgBill, peers?.avgBill ?? null, (n) => `PKR ${Math.round(n).toLocaleString("en-US")}`),
    },
    {
      label: "Cost per unit",
      value: s.rate !== null ? `PKR ${s.rate.toFixed(2)}` : "—",
      ...deltaOf(pctChange(s.rate, s.prevRate)),
      caption: s.prevRate !== null ? "vs previous bill" : "Latest bill, all-in",
      hint: "The latest current bill divided by its units, so taxes, fuel adjustments and fixed charges are included.",
      peer: peer(s.rate, peers?.rate ?? null, (n) => `PKR ${n.toFixed(2)}`),
    },
  ];
  return <KpiGrid items={stats} />;
}

/* ------------------------------------------ bill modal ------------------------------------------ */

export function BillDetailModal() {
  const { viewBillId, viewBill, openChat } = useChat();
  useConnectionNames(); // re-render when a connection is renamed
  const bill = getBill(viewBillId);
  const image = useBillImage(bill?.id);
  const [showImage, setShowImage] = useState(false);
  if (!bill) return null;
  return (
    <Modal isOpen onOpenChange={(o) => !o && viewBill(null)} size="xl" className="max-h-[90vh]">
      <ModalHeader title={billTitle(bill)} description={`${connectionLabel(bill)} · added ${formatDate(bill.addedAt.slice(0, 10))}`}>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="small"
            onClick={() => {
              viewBill(null);
              openChat({ billId: bill.id });
            }}
          >
            Ask about this bill
          </Button>
          {image && (
            <Button size="small" variant="secondary" onClick={() => setShowImage((v) => !v)}>
              {showImage ? "Hide image" : "Show bill image"}
            </Button>
          )}
        </div>
      </ModalHeader>
      <ModalBody className="flex flex-col gap-4 pt-3">
        {showImage && image && (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL
          <img src={image} alt={`Bill image: ${billTitle(bill)}`} className="w-full rounded-2xl border border-border-button-default" />
        )}
        <BillDetails record={bill.record} facts={computeFacts(bill.record.extraction)} />
      </ModalBody>
    </Modal>
  );
}

/* ------------------------------------------ empty state ------------------------------------------ */

export function EmptyDashboard() {
  const { openChat } = useChat();
  const storageMode = useStorageMode();
  const features = [
    { icon: RiBarChartBoxLine, title: "Your usage, month by month", text: "Every bill carries a year of history, so one upload already fills the charts." },
    { icon: RiLightbulbFlashLine, title: "What changed and why", text: "Due dates, late fees, fuel adjustments, arrears and unusual usage, flagged for you." },
    { icon: RiChat3Line, title: "Ask in plain English", text: "\"Why is this bill higher?\" \"How much is tax?\" Answers use your bill's own numbers." },
  ];
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 py-10">
      <div className="flex max-w-xl flex-col items-center gap-3 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-background-secondary-default">
          <RiFlashlightLine className="size-7 text-foreground-icon-primary" aria-hidden />
        </span>
        <h1 className="text-title-1-semibold text-text-primary">Your electricity, at a glance</h1>
        <p className="text-body-regular text-text-secondary">
          Add a K-Electric, LESCO or IESCO bill (a PDF, photo, scan or screenshot). The assistant reads it, and your dashboard builds up with
          every bill you add.
        </p>
        <Button onClick={() => openChat()} className="mt-2">
          Add your first bill
        </Button>
        <p className="flex items-center gap-1.5 text-body-2-regular text-text-tertiary">
          <RiShieldCheckLine className="size-4" aria-hidden />
          {storageMode === "server" ? "Bills are saved for this dashboard" : "Bills stay in this browser"}, with names, addresses and account numbers
          blacked out on the images. Names and addresses are never read, and account numbers are never stored.
        </p>
      </div>
      <div className="grid w-full max-w-4xl gap-3 md:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="flex flex-col gap-2 rounded-2xl bg-background-secondary-default p-4">
            <f.icon className="size-5 text-foreground-icon-secondary" aria-hidden />
            <p className="text-body-medium text-text-primary">{f.title}</p>
            <p className="text-body-2-regular text-text-secondary">{f.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Small "Due" badge for the page header. */
export function DueBadge({ s }: { s: DashboardSummary }) {
  const d = s.payable.daysLeft;
  if (d === null || d < 0) return null;
  return (
    <Chip variant="subtle" color={d <= 3 ? "rose" : "neutral"}>
      Due in {d} day{d === 1 ? "" : "s"}
    </Chip>
  );
}
