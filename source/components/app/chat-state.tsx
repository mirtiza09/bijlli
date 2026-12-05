"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { addBill, getBill } from "@/lib/bill-store";
import { ApiError, api, isPdf, prepareUpload } from "@/lib/client";
import { billTitle } from "@/lib/dashboard";
import { keepableImage } from "@/lib/redact";
import { useModel } from "./model-context";

/**
 * State behind the AI chat drawer: the conversation, the bill being
 * discussed, and the upload → read → add-to-dashboard flow. Lives above the
 * drawer so closing it keeps the conversation.
 */

export type ChatMessage =
  | { id: string; role: "assistant"; kind: "text"; text: string }
  | { id: string; role: "user"; kind: "text"; text: string }
  | { id: string; role: "user"; kind: "image"; url: string | null; name: string }
  | { id: string; role: "assistant"; kind: "reading"; name: string }
  | { id: string; role: "assistant"; kind: "thinking" }
  | { id: string; role: "assistant"; kind: "bill"; billId: string; replaced: boolean }
  | { id: string; role: "assistant"; kind: "error"; text: string; retry?: () => void };

type ChatState = {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Opens the drawer, optionally focused on a stored bill. */
  openChat: (opts?: { billId?: string }) => void;
  messages: ChatMessage[];
  busy: boolean;
  activeBillId: string | null;
  setActiveBillId: (id: string | null) => void;
  uploadBill: (file: File) => Promise<void>;
  ask: (question: string) => Promise<void>;
  reset: () => void;
  /** Bill shown in the details modal (anywhere in the app). */
  viewBillId: string | null;
  viewBill: (id: string | null) => void;
};

const Ctx = createContext<ChatState | null>(null);
const uid = () => Math.random().toString(36).slice(2, 10);

export function ChatProvider({ children }: { children: ReactNode }) {
  const { model } = useModel();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [activeBillId, setActiveBillIdState] = useState<string | null>(null);
  const [viewBillId, viewBill] = useState<string | null>(null);
  const busyRef = useRef(false);

  const push = useCallback((m: ChatMessage) => setMessages((xs) => [...xs, m]), []);
  const replace = useCallback((id: string, m: ChatMessage) => setMessages((xs) => xs.map((x) => (x.id === id ? m : x))), []);

  const activeRef = useRef<string | null>(null);
  const hasMessages = useRef(false);
  useEffect(() => {
    hasMessages.current = messages.length > 0;
  }, [messages]);
  // Retry buttons call the latest version of these through refs.
  const uploadRef = useRef<(file: File) => Promise<void>>(async () => {});
  const askRef = useRef<(q: string) => Promise<void>>(async () => {});

  const setActiveBillId = useCallback(
    (id: string | null) => {
      const bill = getBill(id);
      if (id && id !== activeRef.current && bill && hasMessages.current) {
        push({ id: uid(), role: "assistant", kind: "text", text: `Now answering questions about your ${billTitle(bill)} bill.` });
      }
      activeRef.current = id;
      setActiveBillIdState(id);
    },
    [push],
  );

  const run = useCallback(async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await fn();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const uploadBill = useCallback(
    (file: File): Promise<void> =>
      run(async () => {
        // A PDF shows as a file chip until its first page has been drawn.
        const imageId = uid();
        const pdf = isPdf(file);
        push({ id: imageId, role: "user", kind: "image", url: pdf ? null : URL.createObjectURL(file), name: file.name });
        const readingId = uid();
        push({ id: readingId, role: "assistant", kind: "reading", name: file.name });
        try {
          const blob = await prepareUpload(file);
          if (pdf) replace(imageId, { id: imageId, role: "user", kind: "image", url: URL.createObjectURL(blob), name: file.name });
          const billId = file.name.replace(/\.[^.]+$/, "").slice(0, 80) || "upload";
          const { record, identity } = await api.extract(blob, billId, model);
          // Keep and show only a copy with personal details blacked out.
          const kept = await keepableImage(blob, identity.redactions);
          if (kept) replace(imageId, { id: imageId, role: "user", kind: "image", url: URL.createObjectURL(kept), name: file.name });
          const { bill, replaced } = addBill(record, file.name, kept ?? undefined, identity);
          activeRef.current = bill.id;
          setActiveBillIdState(bill.id);
          replace(readingId, { id: readingId, role: "assistant", kind: "bill", billId: bill.id, replaced });
        } catch (e) {
          const err = e instanceof ApiError ? e : new ApiError("UNKNOWN", "Something went wrong while reading the bill.");
          replace(readingId, {
            id: readingId,
            role: "assistant",
            kind: "error",
            text: err.message,
            retry: () => {
              setMessages((xs) => xs.filter((x) => x.id !== readingId));
              void uploadRef.current(file);
            },
          });
        }
      }),
    [model, push, replace, run],
  );

  const ask = useCallback(
    (question: string): Promise<void> =>
      run(async () => {
        const q = question.trim();
        if (!q) return;
        push({ id: uid(), role: "user", kind: "text", text: q });
        const bill = getBill(activeBillId);
        if (!bill) {
          push({
            id: uid(),
            role: "assistant",
            kind: "text",
            text: "Upload a bill first (drop a PDF or image here, or use the attach button), or pick one of your saved bills below. Then I can answer questions about it.",
          });
          return;
        }
        const thinkingId = uid();
        push({ id: thinkingId, role: "assistant", kind: "thinking" });
        try {
          const { answer } = await api.ask(bill.record, q, model);
          replace(thinkingId, { id: thinkingId, role: "assistant", kind: "text", text: answer });
        } catch (e) {
          replace(thinkingId, {
            id: thinkingId,
            role: "assistant",
            kind: "error",
            text: e instanceof ApiError ? e.message : "Something went wrong while answering.",
            retry: () => {
              setMessages((xs) => xs.filter((x) => x.id !== thinkingId && !(x.role === "user" && x.kind === "text" && x.text === q)));
              void askRef.current(q);
            },
          });
        }
      }),
    [activeBillId, model, push, replace, run],
  );

  useEffect(() => {
    uploadRef.current = uploadBill;
    askRef.current = ask;
  }, [uploadBill, ask]);

  const openChat = useCallback(
    (opts?: { billId?: string }) => {
      if (opts?.billId) setActiveBillId(opts.billId);
      setOpen(true);
    },
    [setActiveBillId],
  );

  const reset = useCallback(() => {
    setMessages((xs) => {
      xs.forEach((m) => m.kind === "image" && m.url && URL.revokeObjectURL(m.url));
      return [];
    });
  }, []);

  return (
    <Ctx.Provider
      value={{ open, setOpen, openChat, messages, busy, activeBillId, setActiveBillId, uploadBill, ask, reset, viewBillId, viewBill }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useChat(): ChatState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useChat must be used inside <ChatProvider>");
  return v;
}
