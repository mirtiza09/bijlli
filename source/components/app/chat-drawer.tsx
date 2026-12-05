"use client";

import {
  RiArrowUpLine,
  RiAttachment2,
  RiCheckboxCircleFill,
  RiCloseLine,
  RiErrorWarningLine,
  RiFileImageLine,
  RiFilePdf2Line,
} from "@remixicon/react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Button as AriaButton } from "react-aria-components";
import { AgentThinking } from "@/components/application/agent-thinking/agent-thinking";
import { ComposerLoader } from "@/components/application/composer-loader/composer-loader";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { IconButton } from "@/components/base/buttons/icon-button";
import { FileUpload } from "@/components/base/file-upload/file-upload";
import { Select, SelectItem } from "@/components/base/select/select";
import { Modal, ModalBody, ModalHeader } from "@/components/base/modal/modal";
import { TextareaBase } from "@/components/base/textarea/textarea";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";
import { getBill, useBills, useStorageMode } from "@/lib/bill-store";
import { ACCEPTED_EXTENSIONS, ACCEPTED_TYPES, formatDate, isAcceptedFile, num, pkr } from "@/lib/client";
import { useConnectionNames } from "@/lib/connection-names";
import { billTitle, connectionLabel } from "@/lib/dashboard";
import { cx } from "@/utils/cx";
import { ChatAnswer } from "./chat-answer";
import { useChat, type ChatMessage } from "./chat-state";
import { ModelPicker } from "./model-picker";


/** The busy band around the composer, in the lime scheme (lime 200 → 500; the loader needs hex). */
const LOADER_LIME: [string, string, string, string] = ["#d9f99d", "#a3e635", "#84cc16", "#bef264"];

/** The bill picker's "no bill" choice. */
const NO_BILL = "__no-bill__";

/** Short chips that send a full question. */
const SUGGESTIONS = [
  { label: "What do I pay, and by when?", question: "How much do I need to pay, by when, and what happens if I pay late?" },
  { label: "Why this amount?", question: "Why is this bill the amount it is? Is it higher or lower than usual, and why?" },
  { label: "Explain the charges", question: "Explain each charge and tax on this bill in simple words." },
  { label: "How much is tax?", question: "How much of this bill is taxes, and what are they?" },
  { label: "Next month's estimate", question: "What will my next bill likely be, in units and rupees?" },
  { label: "Compare with last year", question: "How does this month compare with the same month last year?" },
];

/**
 * The AI chat as a panel docked under the header. Opening it narrows the
 * dashboard instead of covering it; on small screens it fills the area
 * below the header.
 */
export function ChatPanel() {
  const chat = useChat();
  const fade = useScrollFade();
  const storageMode = useStorageMode();
  useConnectionNames(); // re-render when a connection is renamed
  const bills = useBills();
  const [draft, setDraft] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const active = getBill(chat.activeBillId);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.messages, chat.open]);

  function send(text = draft) {
    if (!text.trim() || chat.busy) return;
    setDraft("");
    void chat.ask(text);
  }

  function takeFiles(files: FileList | null | undefined) {
    const f = Array.from(files ?? []).find(isAcceptedFile);
    if (f) void chat.uploadBill(f);
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    takeFiles(e.dataTransfer.files);
  };

  return (
    <aside
      aria-label="Bill assistant"
      inert={!chat.open}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) chat.setOpen(false);
      }}
      className={cx(
        "z-30 shrink-0 overflow-hidden bg-background-primary-default",
        "fixed inset-x-0 bottom-0 top-(--header-h) lg:sticky lg:inset-auto lg:top-(--header-h) lg:h-[calc(100dvh-var(--header-h))]",
        "lg:border-s lg:border-separator-border lg:transition-[width] lg:duration-300 lg:ease-[cubic-bezier(0.22,1,0.36,1)]",
        chat.open ? "lg:w-[440px]" : "max-lg:hidden lg:w-0 lg:border-s-0",
      )}
    >
      <div
        className="relative flex h-full w-full flex-col gap-3 pt-4 lg:w-[440px]"
        onDragOver={(e) => {
          if ([...e.dataTransfer.items].some((i) => i.kind === "file")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={onDrop}
      >
        <div className="flex flex-col gap-3 px-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-title-3-semibold text-text-primary">Bill assistant</h2>
              <p className="text-body-regular text-text-secondary">Upload a bill to add it to your dashboard, then ask anything about it.</p>
            </div>
            <IconButton size="small" icon={RiCloseLine} aria-label="Close the assistant" title="Close" onClick={() => chat.setOpen(false)} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ModelPicker />
            {chat.messages.length > 0 && (
              <Button variant="ghost" size="small" onClick={chat.reset} disabled={chat.busy}>
                Clear chat
              </Button>
            )}
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col">
          <div onScroll={fade.onScroll} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-2">
            {chat.messages.length === 0 ? (
              <Welcome hasBills={bills.length > 0} onFile={(f) => void chat.uploadBill(f)} />
            ) : (
              chat.messages.map((m) => <Message key={m.id} m={m} onSuggest={send} />)
            )}
            <div ref={endRef} />
          </div>
          <ScrollFade progress={fade.progress} surfaceClassName="from-background-primary-default" />
        </div>

        <div className="flex flex-col gap-2 px-4 pb-3">
          {bills.length > 0 && (
            <Select
              aria-label="Bill the questions are about"
              size="sm"
              selectedKey={active ? active.id : NO_BILL}
              onSelectionChange={(k) => chat.setActiveBillId(k === null || k === NO_BILL ? null : String(k))}
              renderValue={() => (active ? `Asking about: ${billTitle(active)}` : "No particular bill")}
            >
              <SelectItem id={NO_BILL} textValue="No particular bill">
                <span className="flex flex-col">
                  <span className="text-body-medium text-text-primary">No particular bill</span>
                  <span className="text-caption-1-medium text-text-secondary">Upload one, or pick it here when you have a question</span>
                </span>
              </SelectItem>
              {[...bills].reverse().map((b) => (
                <SelectItem key={b.id} id={b.id} textValue={billTitle(b)}>
                  <span className="flex flex-col">
                    <span className="text-body-medium text-text-primary">{billTitle(b)}</span>
                    <span className="text-caption-1-medium text-text-secondary">{connectionLabel(b)}</span>
                  </span>
                </SelectItem>
              ))}
            </Select>
          )}
          <ComposerLoader active={chat.busy} radius={24} colors={LOADER_LIME}>
            <form
              className="flex items-end gap-1.5 p-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <IconButton
                type="button"
                icon={RiAttachment2}
                aria-label="Attach a bill image"
                onClick={() => fileInput.current?.click()}
                disabled={chat.busy}
              />
              <TextareaBase
                aria-label="Message"
                rows={1}
                autoResize
                maxRows={6}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder={active ? "Ask about this bill…" : "Attach a bill, or ask a question…"}
                fieldClassName="flex-1 bg-transparent ring-0! px-1 py-1.5"
                maxLength={1000}
              />
              <IconButton
                type="submit"
                icon={RiArrowUpLine}
                aria-label="Send"
                disabled={chat.busy || !draft.trim()}
                className="border-transparent bg-button-ghost-background text-button-ghost-foreground shadow-none hover:border-transparent hover:bg-button-ghost-hover active:border-transparent active:bg-button-ghost-active disabled:border-transparent disabled:bg-button-ghost-disabled disabled:text-button-ghost-disabled-foreground disabled:opacity-100"
              />
            </form>
          </ComposerLoader>
          <input
            ref={fileInput}
            type="file"
            accept={[...ACCEPTED_TYPES, ".pdf"].join(",")}
            hidden
            onChange={(e) => {
              takeFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <p className="text-center text-caption-1-medium text-text-secondary">
            {storageMode === "server"
              ? "Bills are saved for this dashboard, with names, addresses and account numbers blacked out. Account numbers are never stored."
              : "Bills stay in this browser, with names, addresses and account numbers blacked out. Account numbers are never stored."}
          </p>
        </div>

        {dragging && (
          <div className="pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-3xl border-2 border-dashed border-brand-stroke bg-background-primary-default/90">
            <p className="flex items-center gap-2 text-headline-medium text-text-primary">
              <RiFileImageLine className="size-6 text-foreground-icon-secondary" aria-hidden />
              Drop the bill to read it
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}

function Welcome({ hasBills, onFile }: { hasBills: boolean; onFile: (f: File) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <AssistantRow>
        <p className="text-body-regular text-text-primary">
          Hi. Send me a PDF, photo, scan or screenshot of a K-Electric, LESCO or IESCO bill. I&apos;ll read every amount, date and charge,
          add it to your dashboard, and answer your questions about it in plain English.
        </p>
        {hasBills && (
          <p className="text-body-regular text-text-secondary">You can also pick one of your saved bills below and ask about it.</p>
        )}
      </AssistantRow>
      <FileUpload allowedExtensions={ACCEPTED_EXTENSIONS} maxBytes={20 * 1024 * 1024} onUploadComplete={onFile} />
    </div>
  );
}

function AssistantRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">{children}</div>
  );
}

/** An uploaded bill in the chat: a thumbnail that opens the full image in a modal. */
function BillThumbnail({ url, name }: { url: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AriaButton
        onPress={() => setOpen(true)}
        aria-label={`View ${name} larger`}
        className="max-w-[70%] cursor-zoom-in rounded-2xl outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-border-focus-ring"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
        <img src={url} alt={`Uploaded bill ${name}`} className="max-h-48 rounded-2xl border border-border-button-default object-contain" />
      </AriaButton>
      <Modal isOpen={open} onOpenChange={setOpen} size="xl" className="max-h-[90vh]">
        <ModalHeader title={name} />
        <ModalBody className="pt-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
          <img src={url} alt={`Bill image: ${name}`} className="w-full rounded-2xl border border-border-button-default" />
        </ModalBody>
      </Modal>
    </>
  );
}

function Message({ m, onSuggest }: { m: ChatMessage; onSuggest: (q: string) => void }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        {m.kind === "image" && m.url ? (
          <BillThumbnail url={m.url} name={m.name} />
        ) : m.kind === "image" ? (
          <span className="flex max-w-[70%] items-center gap-2.5 rounded-2xl border border-border-button-default bg-background-primary-default px-3 py-2.5">
            <RiFilePdf2Line className="size-5 shrink-0 text-foreground-icon-secondary" aria-hidden />
            <span className="truncate text-body-2-medium text-text-primary">{m.name}</span>
          </span>
        ) : (
          <p className="max-w-[85%] rounded-2xl rounded-ee-md bg-button-ghost-background px-3.5 py-2 text-body-regular whitespace-pre-wrap text-button-ghost-foreground">
            {m.text}
          </p>
        )}
      </div>
    );
  }
  switch (m.kind) {
    case "text":
      return (
        <AssistantRow>
          <ChatAnswer text={m.text} />
        </AssistantRow>
      );
    case "reading":
      return (
        <AssistantRow>
          <AgentThinking variant="wave" label="Reading your bill" />
          <p className="text-caption-1-medium text-text-secondary">Checking every line and total. This usually takes under a minute.</p>
        </AssistantRow>
      );
    case "thinking":
      return (
        <AssistantRow>
          <AgentThinking variant="spin" label="Working it out" />
        </AssistantRow>
      );
    case "error":
      return (
        <AssistantRow>
          <div role="alert" className="flex items-start gap-2 rounded-2xl border border-border-error-default bg-background-secondary-default p-3">
            <RiErrorWarningLine className="mt-0.5 size-4 shrink-0 text-text-error-primary" aria-hidden />
            <div className="flex flex-col items-start gap-2">
              <p className="text-body-regular text-text-error-primary">{m.text}</p>
              {m.retry && (
                <Button variant="secondary" size="small" onClick={m.retry}>
                  Try again
                </Button>
              )}
            </div>
          </div>
        </AssistantRow>
      );
    case "bill":
      return <BillMessage billId={m.billId} replaced={m.replaced} onSuggest={onSuggest} />;
  }
}

function BillMessage({ billId, replaced, onSuggest }: { billId: string; replaced: boolean; onSuggest: (q: string) => void }) {
  const chat = useChat();
  const bills = useBills();
  const bill = bills.find((b) => b.id === billId);
  if (!bill) {
    return (
      <AssistantRow>
        <p className="text-body-regular text-text-secondary">This bill was removed from your dashboard.</p>
      </AssistantRow>
    );
  }
  const l = bill.record.extraction.level1;
  const issues = bill.record.validation.issues;
  const cells = [
    { label: "Payable by due date", value: pkr(l.payable_within_due_date) },
    { label: "Due date", value: formatDate(l.due_date) },
    { label: "Units", value: num(l.units_consumed) },
    { label: "After due date", value: pkr(l.payable_after_due_date) },
  ];
  return (
    <AssistantRow>
      <p className="text-body-regular text-text-primary">
        I read your <span className="text-body-medium">{billTitle(bill)}</span> bill and {replaced ? "updated it on" : "added it to"} your dashboard.
      </p>
      <div className="flex flex-col gap-3 rounded-2xl bg-background-secondary-default p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="min-w-0 truncate text-title-3-semibold text-text-primary">{connectionLabel(bill)}</h3>
          <Chip variant="subtle" color={issues.length ? "yellow" : "lime"}>
            <span className="flex items-center gap-1">
              {issues.length ? <RiErrorWarningLine className="size-3.5" aria-hidden /> : <RiCheckboxCircleFill className="size-3.5" aria-hidden />}
              {issues.length ? "Totals need a check" : "Totals reconcile"}
            </span>
          </Chip>
        </div>
        <dl className="grid grid-cols-2 gap-2">
          {cells.map((c) => (
            <div key={c.label} className="flex flex-col rounded-2lg bg-background-primary-default p-2.5">
              <dt className="text-caption-1-medium text-text-secondary">{c.label}</dt>
              <dd className="text-headline-medium text-text-primary tabular-nums">{c.value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <Button variant="secondary" size="small" onClick={() => chat.viewBill(bill.id)}>
            View full details
          </Button>
        </div>
      </div>
      <p className="text-body-medium text-text-secondary">Ask me something</p>
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => onSuggest(s.question)}
            disabled={chat.busy}
            className={cx(
              // Suggestions stay neutral grey: they are prompts, not actions.
              "rounded-full border border-border-button-default bg-background-primary-default px-3 py-1.5 text-body-medium text-text-secondary",
              "outline-none transition-colors duration-150 hover:border-border-button-hover hover:bg-background-primary-hover hover:text-text-primary",
              "focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:cursor-not-allowed disabled:opacity-50",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
    </AssistantRow>
  );
}
