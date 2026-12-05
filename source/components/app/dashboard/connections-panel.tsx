"use client";

import { RiChat3Line, RiDeleteBinLine, RiEyeLine } from "@remixicon/react";
import { useState } from "react";
import { Accordion, AccordionItem } from "@/components/base/accordion/accordion";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { IconButton } from "@/components/base/buttons/icon-button";
import { AlertDialog } from "@/components/base/modal/modal";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { toast } from "@/components/base/toast/toast";
import { removeBill, type StoredBill } from "@/lib/bill-store";
import { formatDate, num, pkr } from "@/lib/client";
import { renameConnection } from "@/lib/connection-names";
import { daysBetween, longMonth, type Connection } from "@/lib/dashboard";
import { useChat } from "../chat-state";
import { RenameField } from "./connection-select";

/**
 * Bills managed per connection: each connection (one account, named after
 * provider, tariff and load unless renamed) expands to its own bills, with rename, add,
 * ask and remove at the connection level.
 */

const monthOf = (b: StoredBill) => b.record.extraction.level1.bill_month;
const monthLabel = (m: string | null) => (m && /^\d{4}-\d{2}$/.test(m) ? longMonth(m) : "Unknown month");

export function ConnectionsPanel({ connections, totalBills }: { connections: Connection[]; totalBills: number }) {
  const { openChat } = useChat();
  const [removing, setRemoving] = useState<Connection | null>(null);
  const single = connections.length === 1;

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl bg-background-secondary-default p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <p className="font-serif text-headline-medium text-text-secondary">{single ? "Bills for this connection" : "Your connections"}</p>
          <p className="text-body-2-medium text-text-tertiary">
            {connections.length} connection{connections.length === 1 ? "" : "s"} · {totalBills} bill{totalBills === 1 ? "" : "s"}, saved in this
            browser
          </p>
        </div>
        <Button variant="secondary" size="small" onClick={() => openChat()}>
          Add a bill
        </Button>
      </div>

      <Accordion
        key={connections.map((c) => c.key).join(",")}
        variant="contained"
        allowsMultipleExpanded
        defaultExpandedKeys={single ? [connections[0].key] : []}
        className="-mx-1"
      >
        {connections.map((c) => (
          <AccordionItem key={c.key} id={c.key} title={<ConnectionHeader c={c} />} description={<ConnectionMeta c={c} />}>
            <ConnectionBody c={c} onRemove={() => setRemoving(c)} />
          </AccordionItem>
        ))}
      </Accordion>

      <AlertDialog
        isOpen={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove this connection?"
        description={
          removing
            ? `${removing.label} and its ${removing.bills.length} bill${removing.bills.length === 1 ? "" : "s"} will be removed from your dashboard. You can add them again by uploading them.`
            : undefined
        }
        confirmLabel="Remove connection"
        onConfirm={() => {
          if (removing) {
            removing.bills.forEach((b) => removeBill(b.id));
            renameConnection(removing.key, "");
            toast.success(`Removed ${removing.label}`);
          }
          setRemoving(null);
        }}
      />
    </section>
  );
}

function ConnectionHeader({ c }: { c: Connection }) {
  const l = c.latest.record.extraction.level1;
  return (
    <span className="flex w-full items-baseline justify-between gap-3">
      <span className="truncate">{c.label}</span>
      <span className="shrink-0 text-body-medium text-text-primary tabular-nums">{pkr(l.payable_within_due_date, 0)}</span>
    </span>
  );
}

function ConnectionMeta({ c }: { c: Connection }) {
  const months = c.bills.map(monthOf).filter((m): m is string => Boolean(m));
  const range = months.length ? (months.length > 1 ? `${monthLabel(months[0])} – ${monthLabel(months[months.length - 1])}` : monthLabel(months[0])) : "";
  return (
    <span className="flex w-full items-baseline justify-between gap-3 text-body-2-regular">
      <span className="truncate">
        {c.label !== c.defaultLabel ? `${c.defaultLabel} · ` : ""}
        {c.bills.length} bill{c.bills.length === 1 ? "" : "s"}
        {range ? ` · ${range}` : ""}
      </span>
      <span className="shrink-0 text-text-tertiary">Latest: {monthLabel(monthOf(c.latest))}</span>
    </span>
  );
}

function ConnectionBody({ c, onRemove }: { c: Connection; onRemove: () => void }) {
  const { viewBill, openChat } = useChat();
  const [renaming, setRenaming] = useState(false);
  const [confirm, setConfirm] = useState<StoredBill | null>(null);
  const newestFirst = [...c.bills].reverse();
  const today = new Date();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {renaming ? (
          <span className="w-full max-w-sm">
            <RenameField connection={c} onDone={() => setRenaming(false)} />
          </span>
        ) : (
          <>
            <Button variant="secondary" size="small" onClick={() => setRenaming(true)}>
              Rename
            </Button>
            <Button variant="secondary" size="small" onClick={() => openChat({ billId: c.latest.id })}>
              Ask about the latest bill
            </Button>
            <Button variant="secondary" size="small" onClick={() => openChat()}>
              Add a bill
            </Button>
            <Button variant="danger" size="small" onClick={onRemove} className="ms-auto">
              Remove connection
            </Button>
          </>
        )}
      </div>

      <Table aria-label={`Bills for ${c.label}`} containerClassName="relative" className="min-w-[560px]">
        <TableHeader>
          <TableColumn isRowHeader>Month</TableColumn>
          <TableColumn className="text-end!">Units</TableColumn>
          <TableColumn className="text-end!">Payable</TableColumn>
          <TableColumn>Due</TableColumn>
          <TableColumn>Status</TableColumn>
          <TableColumn className="text-end!">
            <span className="sr-only">Actions</span>
          </TableColumn>
        </TableHeader>
        <TableBody>
          {newestFirst.map((b) => {
            const l = b.record.extraction.level1;
            const issues = b.record.validation.issues.length;
            const days = l.due_date ? daysBetween(l.due_date, today) : null;
            return (
              <TableRow key={b.id} id={b.id}>
                <TableCell>
                  <button type="button" className="text-start text-body-medium text-text-primary outline-none focus-visible:underline" onClick={() => viewBill(b.id)}>
                    {monthLabel(l.bill_month)}
                  </button>
                </TableCell>
                <TableCell className="text-end tabular-nums">{num(l.units_consumed)}</TableCell>
                <TableCell className="text-end tabular-nums">{pkr(l.payable_within_due_date)}</TableCell>
                <TableCell>
                  <span className="flex flex-col">
                    <span className="text-body-regular text-text-primary">{formatDate(l.due_date)}</span>
                    {days !== null && days >= 0 && <span className="text-body-2-regular text-text-tertiary">in {days} days</span>}
                  </span>
                </TableCell>
                <TableCell>
                  <Chip variant="subtle" color={issues ? "yellow" : "lime"}>
                    {issues ? "Check totals" : "Reconciled"}
                  </Chip>
                </TableCell>
                <TableCell>
                  <span className="flex items-center justify-end gap-1">
                    <IconButton size="small" icon={RiEyeLine} aria-label="View details" title="View details" onClick={() => viewBill(b.id)} />
                    <IconButton size="small" icon={RiChat3Line} aria-label="Ask about this bill" title="Ask about this bill" onClick={() => openChat({ billId: b.id })} />
                    <IconButton size="small" icon={RiDeleteBinLine} aria-label="Remove bill" title="Remove bill" onClick={() => setConfirm(b)} />
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <AlertDialog
        isOpen={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Remove this bill?"
        description={confirm ? `The ${monthLabel(monthOf(confirm))} bill will be removed from ${c.label}. You can add it again by uploading it.` : undefined}
        confirmLabel="Remove"
        onConfirm={() => {
          if (confirm) {
            removeBill(confirm.id);
            toast.success(`Removed the ${monthLabel(monthOf(confirm))} bill`);
          }
          setConfirm(null);
        }}
      />
    </div>
  );
}
