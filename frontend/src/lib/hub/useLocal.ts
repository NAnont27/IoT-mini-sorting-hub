"use client";

import { useCallback, useSyncExternalStore } from "react";

// Per-browser conveniences (theme, "pusher tested") read without setState-in-effect and without
// hydration mismatches: the server snapshot is the default, the client reads the real value.

const LOCAL_EVENT = "local-store";

function readLocal(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function useLocalFlag(key: string): [boolean, (value: boolean) => void] {
  const subscribe = useCallback((notify: () => void) => {
    window.addEventListener("storage", notify);
    window.addEventListener(LOCAL_EVENT, notify);
    return () => { window.removeEventListener("storage", notify); window.removeEventListener(LOCAL_EVENT, notify); };
  }, []);
  const value = useSyncExternalStore(subscribe, () => readLocal(key) === "1", () => false);
  const set = useCallback((next: boolean) => {
    try { localStorage.setItem(key, next ? "1" : "0"); } catch { /* private mode: not persisted */ }
    window.dispatchEvent(new Event(LOCAL_EVENT));
  }, [key]);
  return [value, set];
}

export type Theme = "light" | "dark";

function subscribeTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** Theme lives on <html data-theme>; layout.tsx applies the saved choice before first paint. */
export function useTheme(): [Theme, () => void] {
  const theme = useSyncExternalStore<Theme>(
    subscribeTheme,
    () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"),
    () => "light",
  );
  const toggle = useCallback(() => {
    const next: Theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch { /* private mode: not persisted */ }
  }, []);
  return [theme, toggle];
}
