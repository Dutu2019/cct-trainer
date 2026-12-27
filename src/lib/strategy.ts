import { Card, handInfo } from "./cards";
import { Rules } from "./rules";

export type Action = "H" | "S" | "D" | "P" | "R";

export const ACTION_NAMES: Record<Action, string> = {
  H: "Hit",
  S: "Stand",
  D: "Double",
  P: "Split",
  R: "Surrender",
};

/**
 * Raw chart codes:
 *  H hit, S stand, P split,
 *  Dh double else hit, Ds double else stand,
 *  Rh surrender else hit, Rs surrender else stand, Rp surrender else split.
 */
export type ChartCode = "H" | "S" | "P" | "Dh" | "Ds" | "Rh" | "Rs" | "Rp";

/** Dealer up card values in chart order. 11 = Ace. */
export const UPCARDS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

function inRange(up: number, lo: number, hi: number) {
  return up >= lo && up <= hi;
}

/** Multi-deck (4-8 decks) basic strategy chart code for hard totals. */
export function hardCode(total: number, up: number, r: Rules): ChartCode {
  if (r.surrender) {
    if (total === 16 && (up === 9 || up === 10 || up === 11)) return "Rh";
    if (total === 15 && up === 10) return "Rh";
    if (r.h17 && total === 15 && up === 11) return "Rh";
    if (r.h17 && total === 17 && up === 11) return "Rs";
  }
  if (total <= 8) return "H";
  if (total === 9) return inRange(up, 3, 6) ? "Dh" : "H";
  if (total === 10) return inRange(up, 2, 9) ? "Dh" : "H";
  if (total === 11) return up <= 10 || r.h17 ? "Dh" : "H";
  if (total === 12) return inRange(up, 4, 6) ? "S" : "H";
  if (total <= 16) return inRange(up, 2, 6) ? "S" : "H";
  return "S";
}

export function softCode(total: number, up: number, r: Rules): ChartCode {
  if (total <= 14) return inRange(up, 5, 6) ? "Dh" : "H"; // A2, A3
  if (total <= 16) return inRange(up, 4, 6) ? "Dh" : "H"; // A4, A5
  if (total === 17) return inRange(up, 3, 6) ? "Dh" : "H"; // A6
  if (total === 18) {
    if (inRange(up, 3, 6) || (r.h17 && up === 2)) return "Ds";
    if (up === 2 || up === 7 || up === 8) return "S";
    return "H";
  }
  if (total === 19) return r.h17 && up === 6 ? "Ds" : "S";
  return "S";
}

/** Returns the pair code, or null when the pair should be played as a hard total. */
export function pairCode(pair: number, up: number, r: Rules): ChartCode | null {
  switch (pair) {
    case 11:
      return "P";
    case 10:
      return "S";
    case 9:
      return up === 7 || up === 10 || up === 11 ? "S" : "P";
    case 8:
      return r.surrender && r.h17 && up === 11 ? "Rp" : "P";
    case 7:
      return up <= 7 ? "P" : "H";
    case 6:
      return (r.das ? inRange(up, 2, 6) : inRange(up, 3, 6)) ? "P" : "H";
    case 5:
      return null;
    case 4:
      return r.das && inRange(up, 5, 6) ? "P" : null;
    case 3:
    case 2:
      return (r.das ? inRange(up, 2, 7) : inRange(up, 4, 7)) ? "P" : "H";
  }
  return null;
}

export interface Allowed {
  double: boolean;
  split: boolean;
  surrender: boolean;
}

/** The chart code for a hand (before resolving to an allowed action). */
export function chartCode(cards: Card[], up: number, r: Rules, allowSplit = true): ChartCode {
  const h = handInfo(cards);
  if (h.isPair && allowSplit) {
    const pc = pairCode(h.pairValue!, up, r);
    if (pc) return pc;
  }
  if (h.soft) return softCode(h.total, up, r);
  return hardCode(h.total, up, r);
}

export function resolveCode(code: ChartCode, allowed: Allowed): Action {
  switch (code) {
    case "Dh":
      return allowed.double ? "D" : "H";
    case "Ds":
      return allowed.double ? "D" : "S";
    case "Rh":
      return allowed.surrender ? "R" : "H";
    case "Rs":
      return allowed.surrender ? "R" : "S";
    case "Rp":
      return allowed.surrender ? "R" : "P";
    default:
      return code;
  }
}

export function allowedFor(cards: Card[], r: Rules, opts?: { afterSplit?: boolean; splitsLeft?: boolean }): Allowed {
  const two = cards.length === 2;
  const h = handInfo(cards);
  return {
    double: two && (!opts?.afterSplit || r.das),
    split: two && h.isPair && (opts?.splitsLeft ?? true),
    surrender: two && r.surrender && !opts?.afterSplit,
  };
}

export function basicAction(cards: Card[], up: number, r: Rules, allowed?: Allowed): Action {
  const a = allowed ?? allowedFor(cards, r);
  return resolveCode(chartCode(cards, up, r, a.split), a);
}

/** The basic strategy play and an explanation when the chart code was conditional. */
export function basicAnswer(cards: Card[], up: number, r: Rules, allowed?: Allowed): { action: Action; why?: string } {
  const a = allowed ?? allowedFor(cards, r);
  const code = chartCode(cards, up, r, a.split);
  const action = resolveCode(code, a);
  return {
    action,
    why: code.length > 1 ? `Chart: ${code}, so ${ACTION_NAMES[action].toLowerCase()}` : undefined,
  };
}
