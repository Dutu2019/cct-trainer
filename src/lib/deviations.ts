import { Card, handInfo, upLabel } from "./cards";
import { Rules } from "./rules";
import { Action, Allowed, allowedFor, basicAction, pairCode } from "./strategy";

export type Level = "easy" | "medium" | "hard";
export const LEVELS: Level[] = ["easy", "medium", "hard"];

export type DevKind = "hard" | "soft" | "pair" | "insurance";

/**
 * One index play (Hi-Lo, true count). Chart convention: do `action` when the
 * true count is at or above `index`; below it, play basic strategy (or hit,
 * when basic strategy already says `action`).
 */
export interface Deviation {
  id: string;
  kind: DevKind;
  /** Hard/soft total, or the pair card value (11 = aces). Unused for insurance. */
  total: number;
  /** Dealer up card, 2-11 (11 = ace). */
  up: number;
  action: Action | "I";
  index: number;
  /** Index to use when the dealer hits soft 17, when it differs. */
  h17Index?: number;
  /** Only applies when the dealer stands on soft 17. */
  s17Only?: boolean;
  level: Level;
  /** Where it comes from, for display. */
  group: "Illustrious 18" | "Fab 4" | "Extended";
}

const d = (
  kind: DevKind,
  total: number,
  up: number,
  action: Action | "I",
  index: number,
  level: Level,
  group: Deviation["group"],
  extra: Partial<Deviation> = {},
): Deviation => ({
  id: `${kind}-${total}-${up}-${action}`,
  kind,
  total,
  up,
  action,
  index,
  level,
  group,
  ...extra,
});

/**
 * Hi-Lo multi-deck indices (6 decks, S17 unless noted). Edit this list to
 * change what is in each chart.
 */
export const DEVIATIONS: Deviation[] = [
  // Easy: the top of the Illustrious 18, the most valuable plays.
  d("insurance", 0, 11, "I", 3, "easy", "Illustrious 18"),
  d("hard", 16, 10, "S", 0, "easy", "Illustrious 18"),
  d("hard", 15, 10, "S", 4, "easy", "Illustrious 18"),
  d("pair", 10, 5, "P", 5, "easy", "Illustrious 18"),
  d("pair", 10, 6, "P", 4, "easy", "Illustrious 18"),
  d("hard", 10, 10, "D", 4, "easy", "Illustrious 18"),
  d("hard", 12, 3, "S", 2, "easy", "Illustrious 18"),
  d("hard", 12, 2, "S", 3, "easy", "Illustrious 18"),
  d("hard", 11, 11, "D", 1, "easy", "Illustrious 18", { h17Index: -1 }),
  // Medium: the rest of the Illustrious 18 plus the Fab 4 surrenders.
  d("hard", 9, 2, "D", 1, "medium", "Illustrious 18"),
  d("hard", 10, 11, "D", 4, "medium", "Illustrious 18", { h17Index: 3 }),
  d("hard", 9, 7, "D", 3, "medium", "Illustrious 18"),
  d("hard", 16, 9, "S", 5, "medium", "Illustrious 18"),
  d("hard", 13, 2, "S", -1, "medium", "Illustrious 18"),
  d("hard", 12, 4, "S", 0, "medium", "Illustrious 18"),
  d("hard", 12, 5, "S", -2, "medium", "Illustrious 18"),
  d("hard", 12, 6, "S", -1, "medium", "Illustrious 18"),
  d("hard", 13, 3, "S", -2, "medium", "Illustrious 18"),
  d("hard", 14, 10, "R", 3, "medium", "Fab 4"),
  d("hard", 15, 10, "R", 0, "medium", "Fab 4"),
  d("hard", 15, 9, "R", 2, "medium", "Fab 4"),
  d("hard", 15, 11, "R", 1, "medium", "Fab 4", { h17Index: -1 }),
  // Hard: extra doubles and splits.
  d("hard", 8, 6, "D", 2, "hard", "Extended"),
  d("hard", 8, 5, "D", 4, "hard", "Extended"),
  d("hard", 10, 9, "D", -1, "hard", "Extended"),
  d("soft", 19, 4, "D", 3, "hard", "Extended"),
  d("soft", 19, 5, "D", 1, "hard", "Extended"),
  d("soft", 19, 6, "D", 1, "hard", "Extended", { s17Only: true }),
  d("soft", 17, 2, "D", 1, "hard", "Extended"),
  d("pair", 10, 4, "P", 6, "hard", "Extended"),
];

const LEVEL_RANK: Record<Level, number> = { easy: 0, medium: 1, hard: 2 };

/** All deviations in the chart for a level (charts are cumulative) and rule set. */
export function deviationsFor(level: Level, r: Rules): Deviation[] {
  return DEVIATIONS.filter(
    (x) =>
      LEVEL_RANK[x.level] <= LEVEL_RANK[level] &&
      !(x.s17Only && r.h17) &&
      !(x.action === "R" && !r.surrender),
  ).map((x) => (r.h17 && x.h17Index !== undefined ? { ...x, index: x.h17Index } : x));
}

/** Only the deviations introduced at this level. */
export function newAtLevel(level: Level, r: Rules): Deviation[] {
  return deviationsFor(level, r).filter((x) => x.level === level);
}

export function indexLabel(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

export function deviationHandLabel(x: Pick<Deviation, "kind" | "total">): string {
  if (x.kind === "insurance") return "Insurance";
  if (x.kind === "pair") return x.total === 11 ? "A,A" : `${x.total},${x.total}`;
  if (x.kind === "soft") return `A,${x.total - 11}`;
  return String(x.total);
}

export function deviationTitle(x: Deviation): string {
  return `${deviationHandLabel(x)} vs ${upLabel(x.up)}`;
}

/** Which chart row a hand belongs to for index purposes. */
function handKind(cards: Card[], up: number, r: Rules, allowed: Allowed): { kind: DevKind; total: number } {
  const h = handInfo(cards);
  if (h.isPair && allowed.split) {
    const pc = pairCode(h.pairValue!, up, r);
    if (pc && pc !== "H") return { kind: "pair", total: h.pairValue! };
  }
  return { kind: h.soft ? "soft" : "hard", total: h.total };
}

/** Floors a true count the way index charts expect (toward minus infinity). */
export function flooredTC(tc: number): number {
  return Math.floor(tc + 1e-9);
}

export interface IndexDecision {
  action: Action;
  /** The deviation that decided the play, if any. */
  deviation: Deviation | null;
}

/**
 * The correct play using basic strategy plus the deviations of `level`,
 * at the (already floored) true count `tc`.
 */
export function indexAction(
  cards: Card[],
  up: number,
  r: Rules,
  tc: number,
  level: Level,
  allowed?: Allowed,
): IndexDecision {
  const a = allowed ?? allowedFor(cards, r);
  const list = deviationsFor(level, r);
  const hk = handKind(cards, up, r, a);
  const match = (x: Deviation) => x.kind === hk.kind && x.total === hk.total && x.up === up;

  let playAllowed = a;
  if (a.surrender) {
    const sur = list.find((x) => match(x) && x.action === "R");
    if (sur) {
      if (tc >= sur.index) return { action: "R", deviation: sur };
      playAllowed = { ...a, surrender: false };
    }
  }

  const basic = basicAction(cards, up, r, playAllowed);
  if (basic === "R") return { action: "R", deviation: null };

  const dev = list.find((x) => match(x) && x.action !== "R" && x.action !== "I");
  if (!dev) return { action: basic, deviation: null };

  if (tc >= dev.index) {
    const act = dev.action as Action;
    if (act === "D" && !playAllowed.double) return { action: basic, deviation: null };
    if (act === "P" && !playAllowed.split) return { action: basic, deviation: null };
    return { action: act, deviation: act === basic ? null : dev };
  }
  if (basic === dev.action) return { action: "H", deviation: dev };
  return { action: basic, deviation: null };
}

export function takeInsurance(tc: number, level: Level, r: Rules): boolean {
  const ins = deviationsFor(level, r).find((x) => x.kind === "insurance");
  return !!ins && tc >= ins.index;
}

/** True counts shown as answer options in the fill-the-chart quiz. */
export const TC_OPTIONS = [-3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7];
