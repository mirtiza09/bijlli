"use client";

import { useMemo, useState } from "react";
import { useChat } from "@/components/app/chat-state";
import { BilledAmountCard, UnitsCard } from "@/components/app/dashboard/chart-cards";
import { AlertsCard, CostBreakdownCard, OutlookCard } from "@/components/app/dashboard/insight-cards";
import { ConnectionsPanel } from "@/components/app/dashboard/connections-panel";
import { DueBadge, EmptyDashboard, KpiRow } from "@/components/app/dashboard/overview-parts";
import { Button } from "@/components/base/buttons/button";
import { Skeleton } from "@/components/base/skeleton/skeleton";
import { Switch } from "@/components/base/switch/switch";
import { useBills, useHydrated } from "@/lib/bill-store";
import { useConnectionNames } from "@/lib/connection-names";
import { ConnectionSelect } from "@/components/app/dashboard/connection-select";
import { longMonth, summarize } from "@/lib/dashboard";
import { peerStats } from "@/lib/peers";

export default function DashboardPage() {
  const bills = useBills();
  const hydrated = useHydrated();
  const { openChat } = useChat();
  const [connection, setConnection] = useState("all");
  const [comparePeers, setComparePeers] = useState(false);
  // Renaming a connection recomputes the summary so every label updates.
  const names = useConnectionNames();

  // Only computed in the browser: the bills live there, and "days until due" depends on today's date.
  const all = useMemo(() => (hydrated ? summarize(bills, "all", new Date()) : null), [bills, hydrated, names]); // eslint-disable-line react-hooks/exhaustive-deps
  // A connection whose bills were all removed falls back to "all".
  const filter = all?.connections.some((c) => c.key === connection) ? connection : "all";
  const view = useMemo(() => (all && filter !== "all" ? summarize(bills, filter, new Date()) : all), [all, bills, filter]);
  // Peer medians: the other connections, or with "All connections" the median connection.
  const peers = useMemo(() => (view && comparePeers ? peerStats(bills, view, filter, new Date()) : null), [bills, view, filter, comparePeers]);
  const hasPeers = (all?.connections.length ?? 0) >= 2;

  if (!hydrated || !view) return <DashboardSkeleton />;
  if (bills.length === 0) return <EmptyDashboard />;

  const first = view.series.find((p) => p.units !== null || p.billed !== null)?.month;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-title-1-semibold text-text-primary">Electricity overview</h1>
            <DueBadge s={view} />
          </div>
          <p className="text-body-regular text-text-secondary">
            {bills.length} bill{bills.length === 1 ? "" : "s"} · {view.connections.length} connection{view.connections.length === 1 ? "" : "s"}
            {first && view.latestMonth ? ` · data from ${longMonth(first)} to ${longMonth(view.latestMonth)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span title={hasPeers ? "Show the median of your other connections next to each figure" : "Add bills for a second connection to compare"}>
            <Switch size="sm" tone="brand" isSelected={comparePeers && hasPeers} onChange={setComparePeers} isDisabled={!hasPeers}>
              <span className="text-body-2-medium text-text-secondary">Peer comparison</span>
            </Switch>
          </span>
          {view.connections.length > 1 && (
            <ConnectionSelect connections={view.connections} value={filter} onChange={setConnection} />
          )}
          <Button onClick={() => openChat()}>
            Add or ask about a bill
          </Button>
        </div>
      </div>

      <KpiRow s={view} peers={peers} />

      <div className="flex flex-col gap-4 xl:flex-row">
        <BilledAmountCard data={view.window} average={view.avgBill} peers={peers} />
        <UnitsCard data={view.window} peers={peers} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <CostBreakdownCard s={view} peers={peers} />
        <AlertsCard s={view} />
        <OutlookCard s={view} peers={peers} />
      </div>

      <ConnectionsPanel connections={view.selected} totalBills={view.bills.length} />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading your dashboard">
      <Skeleton className="h-9 w-72 rounded-lg" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" />
        ))}
      </div>
      <div className="flex flex-col gap-4 xl:flex-row">
        <Skeleton className="h-[344px] flex-1 rounded-2xl" />
        <Skeleton className="h-[344px] flex-1 rounded-2xl" />
      </div>
    </div>
  );
}
