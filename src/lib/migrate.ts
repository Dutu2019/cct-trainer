"use client";

import type { TableSummary } from "./history";
import { supabase } from "./supabase";

/** Settings keys the app used to keep in local storage. */
const SETTING_KEYS = ["cct-rules", "cct-basic", "cct-devdrills", "cct-charts", "cct-count", "cct-table", "cct-ev-game", "cct-ev-bet"];
const OLD_SESSIONS_KEY = "cct-sessions";
/** Raw copy of everything moved, kept in case something goes wrong. */
const BACKUP_KEY = "cct-local-backup";

interface OldTableSession {
  date: string;
  rules: string;
  level: TableSummary["level"];
  hands: number;
  plays: number;
  playsOk: number;
  bets: number;
  betsOk: number;
  units: number;
  ramp: number[];
  silent: boolean;
  mistakes: unknown[];
}

function parse(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * Moves settings and official table sessions saved in this browser (before
 * accounts existed) to the signed-in user's account, then clears them here so
 * another account on this browser does not pick them up. Settings the account
 * already has are left alone. Returns the settings rows it added.
 */
export async function migrateLocalData(userId: string, haveKeys: Set<string>): Promise<{ key: string; value: unknown }[]> {
  if (typeof window === "undefined") return [];
  const ls = window.localStorage;
  const backup: Record<string, string> = {};
  const rows: { user_id: string; key: string; value: unknown }[] = [];
  for (const key of SETTING_KEYS) {
    const raw = ls.getItem(key);
    const value = parse(raw);
    if (raw === null) continue;
    backup[key] = raw;
    if (value !== undefined && !haveKeys.has(key)) rows.push({ user_id: userId, key, value });
  }
  const rawSessions = ls.getItem(OLD_SESSIONS_KEY);
  const old = (parse(rawSessions) as OldTableSession[] | undefined) ?? [];
  if (rawSessions !== null) backup[OLD_SESSIONS_KEY] = rawSessions;
  if (!Object.keys(backup).length) return [];

  const db = supabase();
  if (rows.length) {
    const { error } = await db.from("settings").upsert(rows);
    if (error) {
      console.warn("Could not move local settings:", error.message);
      return [];
    }
  }
  if (Array.isArray(old) && old.length) {
    const sessions = old.map((o) => ({
      kind: "table",
      created_at: o.date,
      summary: {
        rules: o.rules,
        level: o.level,
        hands: o.hands,
        plays: o.plays,
        playsOk: o.playsOk,
        bets: o.bets,
        betsOk: o.betsOk,
        units: o.units,
        ramp: o.ramp,
        betting: o.bets > 0,
        silent: o.silent,
        official: true,
        complete: true,
      } satisfies TableSummary,
      details: { mistakes: o.mistakes ?? [] },
    }));
    const { error } = await db.from("sessions").insert(sessions);
    if (error) {
      console.warn("Could not move local sessions:", error.message);
      return rows.map(({ key, value }) => ({ key, value }));
    }
  }
  ls.setItem(BACKUP_KEY, JSON.stringify({ movedTo: userId, at: new Date().toISOString(), data: backup }));
  for (const key of Object.keys(backup)) ls.removeItem(key);
  return rows.map(({ key, value }) => ({ key, value }));
}
