import { cx } from "@/utils/cx";

/** The peer-median line under a figure, marked with the same deep green as the peer line on the charts. */
export function PeerNote({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cx("flex min-w-0 items-center gap-1.5 text-body-2-medium text-text-secondary tabular-nums", className)}>
      <span className="size-1.5 shrink-0 rounded-full bg-chart-green-1" aria-hidden />
      <span className="truncate" title={typeof children === "string" ? children : undefined}>{children}</span>
    </p>
  );
}
