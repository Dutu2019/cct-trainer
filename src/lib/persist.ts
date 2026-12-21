"use client";

import { useCallback, useSyncExternalStore } from "react";
import { supabase } from "./supabase";

/**
 * Settings saved to the signed-in user's row in the `settings` table. The
 * whole set is loaded once at sign-in (see auth.tsx), kept in memory, and
 * each change is written back after a short pause.
 */

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const values = new Map<string, unknown>();
const cache = new Map<string, { raw: unknown; value: unknown }>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let userId: string | null = null;

const SAVE_DELAY_MS = 500;

function emit(key: string) {
  listeners.get(key)?.forEach((l) => l());
}

/** Replaces the in-memory settings with a user's rows (or clears them on sign-out). */
export function loadSettings(uid: string | null, rows: { key: string; value: unknown }[]) {
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  userId = uid;
  const keys = new Set([...values.keys(), ...rows.map((r) => r.key)]);
  values.clear();
  cache.clear();
  for (const r of rows) values.set(r.key, r.value);
  keys.forEach(emit);
}

function readKey<T>(key: string, fallback: T): T {
  const raw = values.get(key);
  if (raw === undefined) return fallback;
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  const value =
    fallback && typeof fallback === "object" && !Array.isArray(fallback) && raw && typeof raw === "object"
      ? ({ ...fallback, ...raw } as T)
      : (raw as T);
  cache.set(key, { raw, value });
  return value;
}

/** Updates a setting everywhere on the page and saves it for the signed-in user. */
export function writeKey<T>(key: string, value: T) {
  values.set(key, value);
  emit(key);
  if (!userId) return;
  const uid = userId;
  clearTimeout(timers.get(key));
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      supabase()
        .from("settings")
        .upsert({ user_id: uid, key, value, updated_at: new Date().toISOString() })
        .then(({ error }) => error && console.warn(`Could not save setting ${key}:`, error.message));
    }, SAVE_DELAY_MS),
  );
}

/**
 * A setting saved to the user's account under `key`. Objects are merged over
 * `fallback`, so new settings get their defaults. `fallback` must be a stable
 * value (a module-level constant).
 */
export function usePersisted<T>(key: string, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const subscribe = useCallback(
    (cb: Listener) => {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key)!.add(cb);
      return () => {
        listeners.get(key)!.delete(cb);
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
