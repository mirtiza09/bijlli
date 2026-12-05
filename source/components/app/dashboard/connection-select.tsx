"use client";

import { RiCheckLine, RiPencilLine } from "@remixicon/react";
import { useRef, useState, type SyntheticEvent } from "react";
import { InputBase } from "@/components/base/input/input";
import { Select, SelectItem } from "@/components/base/select/select";
import { renameConnection } from "@/lib/connection-names";
import type { Connection } from "@/lib/dashboard";
import { cx } from "@/utils/cx";

/**
 * The dashboard's connection filter. Hovering a connection shows a pencil;
 * pressing it turns the row into a text field (Enter or click away saves,
 * Esc cancels, an empty name goes back to the default label).
 */

// Keeps presses and keys inside the rename controls from selecting the row or
// driving the list's keyboard navigation and typeahead.
const stop = (e: SyntheticEvent) => e.stopPropagation();

export function ConnectionSelect({
  connections,
  value,
  onChange,
}: {
  connections: Connection[];
  value: string;
  onChange: (key: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const selected = connections.find((c) => c.key === value);

  return (
    <Select
      aria-label="Connection"
      size="sm"
      className="min-w-56"
      selectedKey={value}
      onSelectionChange={(k) => onChange(String(k ?? "all"))}
      renderValue={<span className="truncate">{selected ? selected.label : "All connections"}</span>}
    >
      <SelectItem id="all" textValue="All connections">
        All connections
      </SelectItem>
      {connections.map((c) => (
        <SelectItem key={c.key} id={c.key} textValue={c.label} className="group/conn">
          {editing === c.key ? (
            <RenameField connection={c} onDone={() => setEditing(null)} />
          ) : (
            <span className="flex w-full min-w-0 items-center justify-between gap-3">
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{c.label}</span>
                {c.label !== c.defaultLabel && <span className="truncate text-caption-1-medium text-text-tertiary">{c.defaultLabel}</span>}
              </span>
              <span
                role="button"
                aria-label={`Rename ${c.label}`}
                title="Rename"
                className={cx(
                  "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground-icon-secondary",
                  "opacity-0 transition-opacity duration-150 group-hover/conn:opacity-100 group-data-focused/conn:opacity-100",
                  "hover:bg-background-primary-default hover:text-foreground-icon-primary",
                )}
                onPointerDown={stop}
                onPointerUp={stop}
                onMouseDown={stop}
                onClick={(e) => {
                  stop(e);
                  setEditing(c.key);
                }}
              >
                <RiPencilLine className="size-3.5" aria-hidden />
              </span>
            </span>
          )}
        </SelectItem>
      ))}
    </Select>
  );
}

export function RenameField({ connection, onDone }: { connection: Connection; onDone: () => void }) {
  const [name, setName] = useState(connection.label === connection.defaultLabel ? "" : connection.label);
  const finished = useRef(false);
  const save = () => {
    if (finished.current) return;
    finished.current = true;
    renameConnection(connection.key, name);
    onDone();
  };
  const cancel = () => {
    finished.current = true;
    onDone();
  };
  return (
    <span className="flex w-full min-w-64 items-center gap-1.5" onPointerDown={stop} onPointerUp={stop} onMouseDown={stop} onClick={stop}>
      <InputBase
        size="small"
        autoFocus
        aria-label={`Name for ${connection.defaultLabel}`}
        placeholder={connection.defaultLabel}
        value={name}
        maxLength={60}
        fieldClassName="flex-1"
        onChange={(e) => setName(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={save}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
        }}
        onKeyUp={stop}
      />
      <span
        role="button"
        aria-label="Save name"
        title="Save"
        className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-button-ghost-background text-button-ghost-foreground hover:bg-button-ghost-hover"
        // Saves on mouse down, before the field's blur would.
        onMouseDown={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <RiCheckLine className="size-4" aria-hidden />
      </span>
    </span>
  );
}
