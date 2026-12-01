"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "@/lib/api/client";
import type { HubSnapshot } from "@/types/hub";

// One /api/status poll (~1 s) shared by every page, so switching pages never restarts it.
interface HubValue {
  snapshot: HubSnapshot | null;
  connected: boolean;
  connectionError: string;
  busy: boolean;
  toast: { tone: "ok" | "error"; text: string } | null;
  /** POST to the backend; returns true on success. Successful snapshot replaces the polled one. */
  act: (path: string, body: Record<string, unknown>, okText?: string) => Promise<boolean>;
  dismissToast: () => void;
}

const HubContext = createContext<HubValue | null>(null);

export function HubProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<HubSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<HubValue["toast"]>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const data = await api<HubSnapshot>("/api/status", undefined, controller.signal);
        if (!controller.signal.aborted) { setSnapshot(data); setConnected(true); setConnectionError(""); }
      } catch (error) {
        if (!controller.signal.aborted) {
          setConnected(false);
          setConnectionError(error instanceof Error ? error.message : "ติดต่อ backend ไม่ได้");
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 1000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.tone === "ok" ? 3000 : 8000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const act = useCallback(async (path: string, body: Record<string, unknown>, okText?: string) => {
    setBusy(true);
    try {
      const next = await api<HubSnapshot>(path, body);
      setSnapshot(next);
      if (okText) setToast({ tone: "ok", text: okText });
      return true;
    } catch (error) {
      setToast({ tone: "error", text: error instanceof Error ? error.message : "ส่งคำสั่งไม่สำเร็จ" });
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const value = useMemo<HubValue>(() => ({
    snapshot, connected, connectionError, busy, toast, act, dismissToast: () => setToast(null),
  }), [snapshot, connected, connectionError, busy, toast, act]);

  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}

export function useHub() {
  const value = useContext(HubContext);
  if (!value) throw new Error("useHub must be used inside HubProvider");
  return value;
}

/** Stop is allowed in every state and must work even when other actions are busy. */
export async function stopBelt() {
  await api("/api/control", { action: "stop" });
}
