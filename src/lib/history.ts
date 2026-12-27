"use client";

import { useCallback, useEffect, useState } from "react";
import type { Card } from "./cards";
import type { Level } from "./deviations";
import { supabase } from "./supabase";

export type SessionKind = "basic" | "deviations" | "charts" | "count" | "table";

export const KIND_LABEL: Record<SessionKind, string> = {
  basic: "Basic strategy drills",
  deviations: "Deviation drills",
  charts: "Deviation charts",
  count: "Count and decks",
  table: "All-in-one table",
};
export const KINDS = Object.keys(KIND_LABEL) as SessionKind[];

/** One missed decision in a drill. */
export interface MissedDecision {
  player: Card[];
  up: Card;
  picked: string;
  correct: string;
  count?: string;
}

/** Basic strategy and deviation drills. */
export interface DrillSummary {
  rules: string;
  hands: number;
  decisions: number;
  correct: number;
  missed: number;
  pct: number;
  /** True when the drill replayed missed hands. */
  retry: boolean;
  types?: string[];
  level?: Level;
  view?: "tc" | "rc";
}

export interface ChartsSummary {
  rules: string;
  level: Level;
  right: number;
  total: number;
  extra: number;
  pct: number;
}

/** What the count page asks for. */
export type CountMode = "both" | "count" | "decks";
export const COUNT_MODE_LABEL: Record<CountMode, string> = { both: "Both", count: "Count only", decks: "Decks only" };

export interface CountSummary {
  rules: string;
  /** Missing on sessions saved before modes existed, which asked for both. */
  mode?: CountMode;
  asked: number;
  rcOk: number;
  decksOk: number;
  rounds: number;
  speedMs: number;
  precision: number;
  players: number;
  seconds: number;
}

export interface TableSummary {
  rules: string;
  level: Level;
  hands: number;
  plays: number;
  playsOk: number;
  bets: number;
  betsOk: number;
  units: number;
  ramp: number[];
  betting: boolean;
  silent: boolean;
  official: boolean;
  /** False when the player stopped before the set number of hands. */
  complete: boolean;
}

export interface SummaryOf {
  basic: DrillSummary;
  deviations: DrillSummary;
  charts: ChartsSummary;
  count: CountSummary;
  table: TableSummary;
}

export interface StoredSession<K extends SessionKind = SessionKind> {
  id: string;
  user_id: string;
  kind: K;
  created_at: string;
  summary: SummaryOf[K];
  details?: unknown;
}

const listeners = new Map<SessionKind, Set<() => void>>();
function emit(kind: SessionKind) {
  listeners.get(kind)?.forEach((l) => l());
}

/** Saves a finished session to the signed-in user's history. */
export async function saveSession<K extends SessionKind>(kind: K, summary: SummaryOf[K], details?: unknown) {
  const { error } = await supabase().from("sessions").insert({ kind, summary, details: details ?? null });
  if (error) {
    console.warn("Could not save the session:", error.message);
    return false;
  }
  emit(kind);
  return true;
}

const PAGE = 100;

/**
 * One user's sessions of one kind, newest first. Users can read only their
 * own; admins can read anyone's.
 */
export function useHistory<K extends SessionKind>(kind: K, userId: string | undefined) {
  const [sessions, setSessions] = useState<StoredSession<K>[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase()
      .from("sessions")
      .select("id,user_id,kind,created_at,summary")
      .eq("kind", kind)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(PAGE);
    if (error) setError(error.message);
    else {
      setError(null);
      setSessions(data as StoredSession<K>[]);
    }
  }, [kind, userId]);

  useEffect(() => {
    let live = true;
    const run = () => {
      if (live) void load();
    };
    run();
    if (!listeners.has(kind)) listeners.set(kind, new Set());
    listeners.get(kind)!.add(run);
    return () => {
      live = false;
      listeners.get(kind)!.delete(run);
    };
  }, [kind, load]);

  const remove = useCallback(
    async (id: string) => {
      const { error } = await supabase().from("sessions").delete().eq("id", id);
      if (error) setError(error.message);
      else setSessions((all) => all?.filter((s) => s.id !== id) ?? null);
    },
    [],
  );

  return { sessions, error, remove, reload: load };
}
