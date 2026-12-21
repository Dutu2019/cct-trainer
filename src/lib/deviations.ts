import { type Card, handInfo, upLabel } from "./cards";
import type { Rules } from "./rules";
import { type Action, type Allowed, allowedFor, basicAction, hardCode, pairCode } from "./strategy";

export type Level = "easy" | "medium" | "hard" | "expert";
export const LEVELS: Level[] = ["easy", "medium", "hard", "expert"];
export const LEVEL_LABEL: Record<Level, string> = { easy: "Easy", medium: "Medium", hard: "Hard", expert: "Expert" };

export type DevKind = "hard" | "soft" | "pair" | "surrender" | "insurance";
export type Dir = "+" | "-";

/**
 * One index play, written like the Blackjack Apprenticeship charts:
 *  - "4+"  : at true count +4 and above
 *  - "-1-" : at true count -1 and below
 *  - "0+"  : at any positive count;  "0-" : at any negative count
 * When the condition holds, make `action`; otherwise play basic strategy.
 * Surrender rows: "+" means surrender when it holds, "-" means don't surrender when it holds.
 */
export interface Deviation {
  id: string;
  kind: DevKind;
  /** Hard/soft total, or the pair card value (11 = aces). 0 for insurance. */
  total: number;
  /** Dealer up card, 2-11 (11 = ace). */
  up: number;
  action: Action | "I";
  index: number;
  dir: Dir;
  level: Level;
  source: "BJA" | "Illustrious 18 / Fab 4";
}

type Spec = [DevKind, number, number, Action | "I", number, Dir, Level];

const COMMON: Spec[] = [
  ["insurance", 0, 11, "I", 3, "+", "easy"],
  ["hard", 16, 10, "S", 0, "+", "easy"],
  ["hard", 15, 10, "S", 4, "+", "easy"],
  ["pair", 10, 5, "P", 5, "+", "easy"],
  ["pair", 10, 6, "P", 4, "+", "easy"],
  ["hard", 10, 10, "D", 4, "+", "easy"],
  ["hard", 12, 3, "S", 2, "+", "easy"],
  ["hard", 12, 2, "S", 3, "+", "easy"],
  ["hard", 9, 2, "D", 1, "+", "medium"],
  ["hard", 9, 7, "D", 3, "+", "medium"],
  ["hard", 16, 9, "S", 4, "+", "medium"],
  ["hard", 13, 2, "H", -1, "-", "medium"],
  ["hard", 12, 4, "H", 0, "-", "medium"],
  ["hard", 8, 6, "D", 2, "+", "medium"],
  ["surrender", 16, 8, "R", 4, "+", "medium"],
  ["surrender", 16, 9, "R", -1, "-", "medium"],
  ["surrender", 15, 9, "R", 2, "+", "medium"],
  ["surrender", 15, 10, "R", 0, "-", "medium"],
  ["pair", 10, 4, "P", 6, "+", "hard"],
  ["soft", 19, 4, "D", 3, "+", "hard"],
  ["soft", 19, 5, "D", 1, "+", "hard"],
  ["soft", 17, 2, "D", 1, "+", "hard"],
];

const S17_ONLY: Spec[] = [
  ["hard", 11, 11, "D", 1, "+", "easy"],
  ["hard", 10, 11, "D", 4, "+", "medium"],
  ["surrender", 15, 11, "R", 2, "+", "medium"],
  ["soft", 19, 6, "D", 1, "+", "hard"],
];

const H17_ONLY: Spec[] = [
  ["hard", 10, 11, "D", 3, "+", "medium"],
  ["hard", 16, 11, "S", 3, "+", "medium"],
  ["hard", 15, 11, "S", 5, "+", "medium"],
  ["surrender", 15, 11, "R", -1, "+", "medium"],
  ["soft", 19, 6, "S", 0, "-", "hard"],
];

/** Classic Illustrious 18 / Fab 4 plays that the BJA chart leaves out. */
const EXPERT: Spec[] = [
  ["hard", 12, 5, "H", -2, "-", "expert"],
  ["hard", 12, 6, "H", -1, "-", "expert"],
  ["hard", 13, 3, "H", -2, "-", "expert"],
  ["surrender", 14, 10, "R", 3, "+", "expert"],
];

function build(specs: Spec[], source: Deviation["source"]): Deviation[] {
  return specs.map(([kind, total, up, action, index, dir, level]) => ({
    id: `${kind}-${total}-${up}`,
    kind,
    total,
    up,
    action,
    index,
    dir,
    level,
    source,
  }));
}

const S17 = [...build([...COMMON, ...S17_ONLY], "BJA"), ...build(EXPERT, "Illustrious 18 / Fab 4")];
const H17 = [...build([...COMMON, ...H17_ONLY], "BJA"), ...build(EXPERT, "Illustrious 18 / Fab 4")];

const LEVEL_RANK: Record<Level, number> = { easy: 0, medium: 1, hard: 2, expert: 3 };

/** Every deviation in the chart for a level (charts are cumulative) under these rules. */
export function deviationsFor(level: Level, r: Rules): Deviation[] {
  return (r.h17 ? H17 : S17).filter((x) => LEVEL_RANK[x.level] <= LEVEL_RANK[level] && !(x.kind === "surrender" && !r.surrender));
}

export function indexLabel(index: number, dir: Dir): string {
  return `${index}${dir}`;
}

/** Signed count, e.g. "+2", "-1", "0". */
export function signed(n: number, digits = 0): string {
  const s = n.toFixed(digits);
  return n > 0 ? `+${s}` : s;
}

export function deviationHandLabel(x: Pick<Deviation, "kind" | "total">): string {
  if (x.kind === "insurance") return "Insurance";
  if (x.kind === "pair") return x.total === 11 ? "A,A" : x.total === 10 ? "T,T" : `${x.total},${x.total}`;
  if (x.kind === "soft") return `A,${x.total - 11}`;
  return String(x.total);
}

export function deviationTitle(x: Deviation): string {
  const what = x.kind === "surrender" ? `surrender ${x.total}` : deviationHandLabel(x);
  return `${what} vs ${upLabel(x.up)} (${indexLabel(x.index, x.dir)})`;
}

/** Whether a true count (unrounded) meets an index. Counts are floored, as BJA teaches. */
export function meets(tc: number, index: number, dir: Dir): boolean {
  if (index === 0) return dir === "+" ? tc > 1e-9 : tc < -1e-9;
  const f = Math.floor(tc + 1e-9);
  return dir === "+" ? f >= index : f <= index;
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

export interface IndexDecision {
  action: Action;
  /** The deviation that changed the play, if any. */
  deviation: Deviation | null;
}

/** The correct play using basic strategy plus the deviations of `level`, at true count `tc` (unrounded). */
export function indexAction(cards: Card[], up: number, r: Rules, tc: number, level: Level, allowed?: Allowed): IndexDecision {
  const a = allowed ?? allowedFor(cards, r);
  const list = deviationsFor(level, r);
  const hk = handKind(cards, up, r, a);

  // Surrender first.
  if (a.surrender) {
    const h = handInfo(cards);
    const basicSur = (() => {
      if (hk.kind === "pair") return pairCode(hk.total, up, r) === "Rp";
      if (hk.kind === "soft") return false;
      const c = hardCode(h.total, up, r);
      return c === "Rh" || c === "Rs";
    })();
    const dev = hk.kind === "hard" ? list.find((x) => x.kind === "surrender" && x.total === hk.total && x.up === up) : undefined;
    let surrender = basicSur;
    let devHit: Deviation | null = null;
    if (dev) {
      const holds = meets(tc, dev.index, dev.dir);
      surrender = dev.dir === "+" ? holds : !holds;
      if (surrender !== basicSur) devHit = dev;
    }
    if (surrender) return { action: "R", deviation: devHit };
    const rest = indexAction(cards, up, r, tc, level, { ...a, surrender: false });
    return { action: rest.action, deviation: rest.deviation ?? devHit };
  }

  const basic = basicAction(cards, up, r, a);
  const dev = list.find((x) => x.kind === hk.kind && x.total === hk.total && x.up === up);
  if (!dev || !meets(tc, dev.index, dev.dir)) return { action: basic, deviation: null };
  const act = dev.action as Action;
  if (act === "D" && !a.double) return { action: dev.kind === "soft" ? "S" : basic, deviation: null };
  if (act === "P" && !a.split) return { action: basic, deviation: null };
  return { action: act, deviation: act === basic ? null : dev };
}

export function takeInsurance(tc: number, level: Level, r: Rules): boolean {
  const ins = deviationsFor(level, r).find((x) => x.kind === "insurance");
  return !!ins && meets(tc, ins.index, ins.dir);
}

/** Index choices in the fill-the-chart quiz. */
export const INDEX_OPTIONS: { index: number; dir: Dir }[] = [
  ...[-3, -2, -1, 0].map((index) => ({ index, dir: "-" as Dir })),
  ...[-1, 0, 1, 2, 3, 4, 5, 6].map((index) => ({ index, dir: "+" as Dir })),
];
