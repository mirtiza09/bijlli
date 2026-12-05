"use client";

import { SegmentedControl, SegmentedControlItem } from "@/components/base/segmented-control/segmented-control";
import { useModel } from "./model-context";

/** Haiku / Sonnet / Opus switch; the choice is shared app-wide and remembered. */
export function ModelPicker({ className }: { className?: string }) {
  const { health, model, setModel } = useModel();
  if (!health || !model) return null;
  return (
    <SegmentedControl
      aria-label="Model"
      className={className}
      selectedKeys={[model]}
      onSelectionChange={(keys) => {
        const k = [...keys][0];
        if (k !== undefined) setModel(String(k));
      }}
    >
      {health.models.map((m) => (
        <SegmentedControlItem key={m.key} id={m.key} aria-label={`${m.label} (${m.id} via ${health.provider})`}>
          {m.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
