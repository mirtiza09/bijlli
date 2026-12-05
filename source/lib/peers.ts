import type { StoredBill } from "./bill-store";
import { summarize, type DashboardSummary } from "./dashboard";

/**
 * Peer medians for the dashboard: every stat worked out per connection, then
 * the median taken across the peers.
 *
 * - With one connection selected, its peers are all the other connections.
 * - With "All connections", the peers are all of them, so the figures
 *   describe the median connection (the dashboard's own figures there are
 *   totals across connections, so they aren't compared as percentages).
 *
 * Everything stays in the browser, like the bills themselves.
 */

export type PeerStats = {
  /** How many connections the medians are taken over. */
  count: number;
  /** True when the medians describe the median connection rather than other connections. */
  ofAll: boolean;
  amountDue: number | null;
  latestUnits: number | null;
  avgBill: number | null;
  rate: number | null;
  avgUnits: number | null;
  totalBilled12: number | null;
  totalUnits12: number | null;
  breakdownTotal: number | null;
  taxShare: number | null;
  forecastUnits: number | null;
  forecastAmount: number | null;
  summer: number | null;
  winter: number | null;
  /** Median per breakdown item key (energy, gst, …), counting peers without the item as 0. */
  breakdown: Record<string, number>;
  /** Median units and billed amount per month of the dashboard's 12-month window. */
  months: Record<string, { units: number | null; billed: number | null }>;
};

export function median(xs: (number | null | undefined)[]): number | null {
  const v = xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** Median of the peers of the current view, or null when there are none. */
export function peerStats(bills: StoredBill[], view: DashboardSummary, filter: string, today: Date): PeerStats | null {
  const ofAll = filter === "all";
  const peers = view.connections.filter((c) => ofAll || c.key !== filter);
  // With "all", a single connection would just be compared with itself.
  if (peers.length === 0 || (ofAll && peers.length < 2)) return null;

  const sums = peers.map((c) => summarize(bills, c.key, today));
  const pick = (f: (s: DashboardSummary) => number | null | undefined) => median(sums.map(f));

  const itemKeys = new Set(sums.flatMap((s) => s.breakdown.map((i) => i.key)));
  const itemised = sums.filter((s) => s.breakdown.length > 0);
  const breakdown: PeerStats["breakdown"] = {};
  for (const key of itemKeys) {
    const m = median(itemised.map((s) => s.breakdown.find((i) => i.key === key)?.amount ?? 0));
    if (m !== null) breakdown[key] = m;
  }

  const months: PeerStats["months"] = {};
  for (const w of view.window) {
    const points = peers.map((c) => c.series.find((p) => p.month === w.month));
    months[w.month] = { units: median(points.map((p) => p?.units)), billed: median(points.map((p) => p?.billed)) };
  }

  return {
    count: peers.length,
    ofAll,
    amountDue: pick((s) => s.payable.within),
    latestUnits: pick((s) => s.latestUnits),
    avgBill: pick((s) => s.avgBill),
    rate: pick((s) => s.rate),
    avgUnits: pick((s) => s.avgUnits),
    totalBilled12: pick((s) => s.totalBilled12),
    totalUnits12: pick((s) => s.totalUnits12),
    breakdownTotal: pick((s) => (s.breakdown.length ? s.breakdownTotal : null)),
    taxShare: pick((s) => s.taxShare),
    forecastUnits: pick((s) => s.forecast?.units),
    forecastAmount: pick((s) => s.forecast?.amount),
    summer: pick((s) => s.summer),
    winter: pick((s) => s.winter),
    breakdown,
    months,
  };
}

/** "12% above" / "8% below" / "about the same", comparing a figure with the peer median. */
export function versusPeers(value: number | null, peer: number | null): string | null {
  if (value === null || peer === null || peer === 0) return null;
  const p = Math.round(((value - peer) / Math.abs(peer)) * 100);
  if (Math.abs(p) < 2) return "about the same";
  return `${Math.abs(p)}% ${p > 0 ? "above" : "below"}`;
}

/**
 * One line comparing a figure with its peers, e.g. "Peer median PKR 5,200 · 12% above".
 * `short` is for narrow tiles: "Peers PKR 5,200", without the comparison.
 */
export function peerText(peers: PeerStats, value: number | null, peer: number | null, format: (n: number) => string, short = false): string {
  const label = short ? (peers.ofAll ? "Median" : "Peers") : peers.ofAll ? "Median connection" : "Peer median";
  if (peer === null) return `${label}: no data`;
  const vs = peers.ofAll || short ? null : versusPeers(value, peer);
  return `${label} ${format(peer)}${vs ? ` · ${vs}` : ""}`;
}
