"use client";

import { useCallback, useSyncExternalStore } from "react";

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const cache = new Map<string, { raw: string | null; value: unknown }>();

function readKey<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const raw = window.localStorage.getItem(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  let value: T = fallback;
  if (raw !== null) {
    try {
      const parsed = JSON.parse(raw);
      value =
        fallback && typeof fallback === "object" && !Array.isArray(fallback) && parsed && typeof parsed === "object"
          ? ({ ...fallback, ...parsed } as T)
          : (parsed as T);
    } catch {
      value = fallback;
    }
  }
  cache.set(key, { raw, value });
  return value;
}

function emit(key: string) {
  listeners.get(key)?.forEach((l) => l());
}

/** Writes a value to local storage and updates every component using that key. */
export function writeKey<T>(key: string, value: T) {
  window.localStorage.setItem(key, JSON.stringify(value));
  emit(key);
}

/**
 * State saved in this browser's local storage under `key`. Objects are merged
 * over `fallback`, so new settings get their defaults. `fallback` must be a
 * stable value (a module-level constant).
 */
export function usePersisted<T>(key: string, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const subscribe = useCallback(
    (cb: Listener) => {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key)!.add(cb);
      const onStorage = (e: StorageEvent) => e.key === key && cb();
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.get(key)!.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
    [key],
  );
  const value = useSyncExternalStore(
    subscribe,
    () => readKey(key, fallback),
    () => fallback,
  );
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = readKey(key, fallback);
      const v = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      writeKey(key, v);
    },
    [key, fallback],
  );
  return [value, set];
}

/** Settings object helper: `[settings, patch]`. */
export function useSettings<T extends object>(key: string, fallback: T): [T, (patch: Partial<T>) => void] {
  const [value, set] = usePersisted(key, fallback);
  const patch = useCallback((p: Partial<T>) => set((prev) => ({ ...prev, ...p })), [set]);
  return [value, patch];
}
