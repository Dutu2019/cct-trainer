"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_RULES, Rules } from "./rules";

const KEY = "cct-rules";
const listeners = new Set<() => void>();
let cache: Rules | null = null;
let cacheRaw: string | null = null;

function read(): Rules {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
  if (raw === cacheRaw && cache) return cache;
  cacheRaw = raw;
  try {
    cache = raw ? { ...DEFAULT_RULES, ...JSON.parse(raw) } : DEFAULT_RULES;
  } catch {
    cache = DEFAULT_RULES;
  }
  return cache!;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Table rules shared by every trainer, saved in this browser. */
export function useRules(): [Rules, (r: Partial<Rules>) => void] {
  const rules = useSyncExternalStore(subscribe, read, () => DEFAULT_RULES);
  const set = useCallback((patch: Partial<Rules>) => {
    window.localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch }));
    listeners.forEach((l) => l());
  }, []);
  return [rules, set];
}
