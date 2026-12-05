"use client";

import { RiTerminalBoxLine } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { ProgressBar } from "@/components/base/progress/progress";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { toast } from "@/components/base/toast/toast";
import { useModel } from "@/components/app/model-context";
import { ModelPicker } from "@/components/app/model-picker";
import { clearQueue, loadQueue, saveQueue } from "@/lib/batch-queue";
import { addBill } from "@/lib/bill-store";
import { ApiError, api, isAcceptedFile, prepareUpload } from "@/lib/client";
import { keepableImage } from "@/lib/redact";
import { DEFAULT_QUESTIONS, parseCsv, requireColumns, toCsv, type Row } from "@/lib/csv";
import { toLevel1Json, type BillRecord } from "@/lib/schema";

type Status = "queued" | "extracting" | "answering" | "done" | "failed";
type Item = { billId: string; file: File; status: Status; error?: string; record?: BillRecord; answers?: Record<string, string> };
type Templates = { l1?: { fields: string[]; rows: Row[] }; l2?: { fields: string[]; rows: Row[] } };

const STATUS_CHIP: Record<Status, { color: "neutral" | "blue" | "lime" | "rose"; label: string }> = {
  queued: { color: "neutral", label: "Queued" },
  extracting: { color: "blue", label: "Reading bill" },
  answering: { color: "blue", label: "Answering" },
  done: { color: "lime", label: "Done" },
  failed: { color: "rose", label: "Failed" },
};

const queued = (file: File): Item => ({ billId: file.name.replace(/\.[^.]+$/, ""), file, status: "queued" });
const byBillId = (a: Item, b: Item) => a.billId.localeCompare(b.billId);

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function BatchPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [templates, setTemplates] = useState<Templates>({});
  const [running, setRunning] = useState(false);
  const { model } = useModel();
  const billsInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);

  // Bring back the bills and templates chosen earlier in this browser (as Queued).
  useEffect(() => {
    let alive = true;
    void loadQueue<Templates>().then((saved) => {
      if (!alive || !saved) return;
      setItems((xs) => (xs.length ? xs : saved.files.map(queued).sort(byBillId)));
      setTemplates((t) => (t.l1 || t.l2 ? t : saved.templates));
    });
    return () => {
      alive = false;
    };
  }, []);

  function addBills(files: File[]) {
    const seen = new Set(items.map((x) => x.billId));
    const next = [...items, ...files.map(queued).filter((x) => !seen.has(x.billId))].sort(byBillId);
    setItems(next);
    void saveQueue(next.map((x) => x.file), templates);
  }

  function clearAll() {
    setItems([]);
    setTemplates({});
    void clearQueue();
  }

  const update = (billId: string, patch: Partial<Item>) =>
    setItems((xs) => xs.map((x) => (x.billId === billId ? { ...x, ...patch } : x)));

  function questionsFor(billId: string) {
    const rows = templates.l2?.rows.filter((r) => r.bill_id === billId);
    return rows?.length ? rows.map((r) => ({ question_id: r.question_id, question: r.question })) : DEFAULT_QUESTIONS;
  }

  async function runAll() {
    setRunning(true);
    for (const it of items) {
      if (it.status === "done") continue;
      try {
        update(it.billId, { status: "extracting", error: undefined });
        const blob = await prepareUpload(it.file);
        const { record, identity } = await api.extract(blob, it.billId, model);
        // Also adds it to the dashboard, keeping only an image with personal details blacked out.
        addBill(record, it.file.name, (await keepableImage(blob, identity.redactions)) ?? undefined, identity);
        update(it.billId, { status: "answering", record });
        const { answers } = await api.answers(record, questionsFor(it.billId), model);
        update(it.billId, { status: "done", answers });
      } catch (e) {
        update(it.billId, { status: "failed", error: e instanceof ApiError ? e.message : String(e) });
      }
    }
    setRunning(false);
  }

  async function onCsvs(files: FileList | null) {
    const next: Templates = { ...templates };
    for (const f of Array.from(files ?? [])) {
      try {
        const parsed = parseCsv(await f.text());
        if (parsed.fields.includes("json")) {
          requireColumns(parsed.fields, ["bill_id", "json"], f.name);
          next.l1 = parsed;
        } else {
          requireColumns(parsed.fields, ["bill_id", "question_id", "question", "answer"], f.name);
          next.l2 = parsed;
        }
      } catch (e) {
        toast(`Couldn't use ${f.name}`, { status: "error", description: e instanceof Error ? e.message : String(e) });
      }
    }
    setTemplates(next);
    void saveQueue(items.map((x) => x.file), next);
  }

  const done = items.filter((i) => i.status === "done");
  const allDone = items.length > 0 && done.length === items.length;
  const progress = items.length ? (items.filter((i) => i.status === "done" || i.status === "failed").length / items.length) * 100 : 0;

  function buildCsvs() {
    const byId = new Map(items.map((i) => [i.billId, i]));
    const l1 = templates.l1 ?? { fields: ["bill_id", "json"], rows: items.map((i) => ({ bill_id: i.billId, json: "" })) };
    const l2 =
      templates.l2 ?? {
        fields: ["bill_id", "question_id", "question", "answer"],
        rows: items.flatMap((i) => DEFAULT_QUESTIONS.map((q) => ({ bill_id: i.billId, ...q, answer: "" }))),
      };
    const missing = [...new Set([...l1.rows, ...l2.rows].map((r) => r.bill_id))].filter((id) => !byId.get(id)?.record);
    if (missing.length) {
      toast("Some template bills have no result", { status: "error", description: `Upload and process: ${missing.join(", ")}` });
      return;
    }
    const l1Rows = l1.rows.map((r) => ({ ...r, json: JSON.stringify(toLevel1Json(byId.get(r.bill_id)!.record!.extraction.level1)) }));
    const l2Rows = l2.rows.map((r) => ({ ...r, answer: byId.get(r.bill_id)?.answers?.[r.question_id] ?? "" }));
    if (l2Rows.some((r) => !r.answer)) {
      toast("Some answers are missing", { status: "error", description: "Re-run the failed bills before downloading." });
      return;
    }
    download("level1.csv", toCsv(l1.fields, l1Rows));
    download("level2.csv", toCsv(l2.fields, l2Rows));
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-title-2-semibold text-text-primary">Generate level1.csv and level2.csv</h1>
        <p className="text-body-regular text-text-secondary">
          Runs the same extraction and answering logic as the AI chat on a set of bills, fills the CSV templates, and adds every bill to your dashboard.
          Bills can be images or PDFs. Bill IDs come from the file names (KESC_0002.png → KESC_0002). Without templates, the 12 standard questions are used.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-body-2-medium text-text-secondary">Model</span>
          <ModelPicker />
        </div>
        <p className="flex items-center gap-1.5 text-body-2-regular text-text-tertiary">
          <RiTerminalBoxLine className="size-4" aria-hidden />
          For the submission files, the command line is the reference: <code>npm run generate</code> (see README).
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          ref={billsInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
          multiple
          hidden
          onChange={(e) => {
            addBills(Array.from(e.target.files ?? []).filter(isAcceptedFile));
            e.target.value = "";
          }}
        />
        <input ref={csvInput} type="file" accept=".csv,text/csv" multiple hidden onChange={(e) => void onCsvs(e.target.files)} />
        <Button variant="secondary" onClick={() => billsInput.current?.click()} disabled={running}>
          Add bill images
        </Button>
        <Button variant="secondary" onClick={() => csvInput.current?.click()} disabled={running}>
          Add CSV templates (optional)
        </Button>
        <Button onClick={() => void runAll()} disabled={running || items.length === 0 || allDone}>
          {running ? "Processing…" : "Process bills"}
        </Button>
        <Button variant="secondary" onClick={buildCsvs} disabled={running || done.length === 0}>
          Download CSVs
        </Button>
        {(items.length > 0 || templates.l1 || templates.l2) && (
          <Button variant="ghost" onClick={clearAll} disabled={running}>
            Clear
          </Button>
        )}
      </div>

      {(templates.l1 || templates.l2) && (
        <p className="text-body-2-medium text-text-secondary">
          Templates: {templates.l1 ? `level1.csv (${templates.l1.rows.length} rows)` : "level1.csv not added"} ·{" "}
          {templates.l2 ? `level2.csv (${templates.l2.rows.length} rows)` : "level2.csv not added"}
        </p>
      )}

      {items.length > 0 && (
        <>
          <ProgressBar
            label={`${done.length} of ${items.length} bills done`}
            value={progress}
            showValueLabel
            aria-label="Batch progress"
          />
          <Table aria-label="Bills" size="sm">
            <TableHeader>
              <TableColumn isRowHeader>Bill</TableColumn>
              <TableColumn>Status</TableColumn>
              <TableColumn>Provider</TableColumn>
              <TableColumn className="text-end!">Payable</TableColumn>
              <TableColumn>Notes</TableColumn>
            </TableHeader>
            <TableBody>
              {items.map((it) => (
                <TableRow key={it.billId} id={it.billId}>
                  <TableCell>{it.billId}</TableCell>
                  <TableCell>
                    <Chip color={STATUS_CHIP[it.status].color}>{STATUS_CHIP[it.status].label}</Chip>
                  </TableCell>
                  <TableCell>{it.record?.extraction.level1.provider ?? "—"}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {it.record?.extraction.level1.payable_within_due_date?.toLocaleString("en-US") ?? "—"}
                  </TableCell>
                  <TableCell className="max-w-[320px] whitespace-normal text-body-2-regular text-text-secondary">
                    {it.error ??
                      (it.record?.validation.issues.length ? `${it.record.validation.issues.length} total(s) don't reconcile` : "")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </div>
  );
}
