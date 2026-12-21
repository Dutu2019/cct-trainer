import type { Card } from "./cards";
import type { Level } from "./deviations";

export interface Mistake {
  what: "play" | "bet" | "insurance";
  player?: Card[];
  up?: Card;
  picked: string;
  correct: string;
  tc: number;
}

export interface SessionRecord {
  id: string;
  date: string; // ISO
  rules: string;
  level: Level;
  hands: number;
  plays: number;
  playsOk: number;
  bets: number;
  betsOk: number;
  units: number;
  ramp: number[];
  silent: boolean;
  mistakes: Mistake[];
}

export const SESSIONS_KEY = "cct-sessions";
export const NO_SESSIONS: SessionRecord[] = [];
