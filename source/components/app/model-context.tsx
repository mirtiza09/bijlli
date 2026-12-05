"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type Health } from "@/lib/client";

/**
 * Server health plus the user's model choice (Haiku / Sonnet / Opus 5.5),
 * shared by the header's selector and the pages that call the API.
 * The choice is remembered in localStorage.
 */
type ModelState = {
  health: Health | null;
  healthError: boolean;
  /** Selected model key, e.g. "opus"; null until health has loaded. */
  model: string | null;
  setModel: (key: string) => void;
  /** Display name for a model key or id, e.g. "Opus 5.5". */
  labelFor: (keyOrId: string) => string;
};

const STORAGE_KEY = "bill-decoder:model";
const Ctx = createContext<ModelState | null>(null);

export function ModelProvider({ children }: { children: ReactNode }) {
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [model, setModelState] = useState<string | null>(null);

  useEffect(() => {
    api.health().then(
      (h) => {
        setHealth(h);
        let saved: string | null = null;
        try {
          saved = localStorage.getItem(STORAGE_KEY);
        } catch {
          // storage unavailable (private mode): fall back to the default
        }
        const valid = (k: string | null) => k !== null && h.models.some((m) => m.key === k);
        setModelState(valid(saved) ? saved : (h.defaultModel ?? h.models.at(-1)?.key ?? null));
      },
      () => setHealthError(true),
    );
  }, []);

  function setModel(key: string) {
    setModelState(key);
    try {
      localStorage.setItem(STORAGE_KEY, key);
    } catch {
      // not persisted; the choice still applies for this visit
    }
  }

  const labelFor = (keyOrId: string) =>
    health?.models.find((m) => m.key === keyOrId || m.id === keyOrId)?.label ?? keyOrId;

  return <Ctx.Provider value={{ health, healthError, model, setModel, labelFor }}>{children}</Ctx.Provider>;
}

export function useModel(): ModelState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useModel must be used inside <ModelProvider>");
  return v;
}
