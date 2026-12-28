/**
 * Approximate EV / risk-of-ruin model for a Hi-Lo counter:
 *  - off-the-top edge from published rule effects (basic strategy),
 *  - each true count point worth about +0.5% edge,
 *  - true count frequencies from simulating real shoes to the given penetration,
 *  - variance about 1.32 squared units per hand (plus 0.48 covariance for
 *    simultaneous hands),
 *  - bet spread hands are played per hand and change how many hands are dealt
 *    in the shoe simulation.
 */
export interface Game {
  decks: number;
  penetration: number; // 0-1, share of the shoe dealt before the shuffle
  h17: boolean;
  das: boolean;
  surrender: boolean;
  resplitAces: boolean;
  maxHands: number; // most hands after splits: 2, 3 or 4
  payout: number; // blackjack pays, 1.5 or 1.2
  players: number; // others at the table, which speeds the shoe up
}

export interface Betting {
  unit: number; // $ per unit (table minimum)
  /** Units bet per hand by floored true count: index 0 = TC <= 0, 1..5 = TC 1..5, 6 = TC >= 6. 0 = sit out. */
  ramp: number[];
  /** Hands played by floored true count. Missing = one hand; 0 = sit out. */
  hands?: number[];
  bankroll: number;
  roundsPerHour: number;
}

export const RAMP_LABELS = ["≤0", "+1", "+2", "+3", "+4", "+5", "≥+6"];
export const MAX_SPREAD_HANDS = 4;
/** Covariance (in squared units) between two simultaneous hands, mostly from the shared dealer hand. */
export const HANDS_COVARIANCE = 0.48;

const rampIndex = (tc: number) => Math.max(0, Math.min(6, tc));

/** Clamped hand count for a true count bucket (0 = sit out). */
export function handsFor(b: Betting, tc: number): number {
  const raw = b.hands?.[rampIndex(tc)] ?? 1;
  const hands = Math.round(raw);
  return Number.isFinite(hands)
    ? Math.max(0, Math.min(MAX_SPREAD_HANDS, hands))
    : 1;
}

/** Fixed-seed PRNG so identical inputs give identical simulation results. */
function makeRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function baseEdge(g: Game): number {
  const deckAdj: Record<number, number> = {
    1: 0.48,
    2: 0.19,
    4: 0.06,
    5: 0.03,
    6: 0,
    8: -0.02,
  };
  let e = -0.4; // 6 decks, S17, DAS, no surrender, resplit to 4, no RSA, 3:2
  e += deckAdj[g.decks] ?? 0;
  if (g.h17) e -= 0.2;
  if (!g.das) e -= 0.14;
  if (g.surrender) e += g.h17 ? 0.09 : 0.08;
  if (g.resplitAces) e += 0.08;
  if (g.maxHands === 2) e -= 0.04;
  if (g.maxHands === 3) e -= 0.01;
  if (g.payout < 1.5) e -= (1.5 - g.payout) * 4.6; // 6:5 costs about 1.4%
  return e / 100;
}

export const EDGE_PER_TC = 0.005;
export const VARIANCE_PER_HAND = 1.32;

/** Cards used by one simulated round of `seats` player hands plus the dealer, played roughly by basic strategy. */
function playRound(
  shoe: Int8Array,
  pos: number,
  seats: number,
  h17: boolean,
): number {
  let p = pos;
  const up = shoe[p + seats];
  const dealHand = () => {
    let total = 0;
    let soft = 0;
    const add = (v: number) => {
      total += v;
      if (v === 11) soft++;
      while (total > 21 && soft) {
        total -= 10;
        soft--;
      }
    };
    return {
      add,
      get total() {
        return total;
      },
      get soft() {
        return soft > 0;
      },
    };
  };
  const hands = Array.from({ length: seats }, () => dealHand());
  const dealer = dealHand();
  for (let r = 0; r < 2; r++) {
    for (const h of hands) h.add(shoe[p++]);
    dealer.add(shoe[p++]);
  }
  let live = false;
  for (const h of hands) {
    for (;;) {
      const t = h.total;
      if (t >= 21) break;
      const stand = h.soft
        ? t >= 19 || (t === 18 && up <= 8)
        : t >= 17 || (t >= 13 && up <= 6) || (t === 12 && up >= 4 && up <= 6);
      if (stand) break;
      h.add(shoe[p++]);
    }
    if (h.total <= 21) live = true;
  }
  if (live) {
    while (dealer.total < 17 || (h17 && dealer.total === 17 && dealer.soft))
      dealer.add(shoe[p++]);
  }
  return p - pos;
}

export interface TcBucket {
  tc: number; // floored, clamped to -6..+10 for display
  freq: number;
  edge: number;
  units: number;
  hands: number;
}

export interface EvResult {
  base: number;
  buckets: TcBucket[];
  evPerRound: number; // $
  sdPerRound: number; // $
  evPerHour: number;
  sdPerHour: number;
  avgBet: number; // $ over rounds played
  playedShare: number; // rounds with a bet
  advantage: number; // EV / average bet
  ror: number;
  n0: number; // rounds to overcome one SD
}

export function simulate(g: Game, b: Betting, shoes = 300000): EvResult {
  const base = baseEdge(g);
  const n = g.decks * 52;
  const deck = new Int8Array(n);
  {
    let i = 0;
    for (let d = 0; d < g.decks * 4; d++)
      for (let v = 2; v <= 11; v++)
        for (let k = 0; k < (v === 10 ? 4 : 1); k++) deck[i++] = v;
  }
  const tag = (v: number) => (v <= 6 ? 1 : v >= 10 ? -1 : 0);
  const unitsFor = (tc: number) => b.ramp[rampIndex(tc)] ?? 0;
  const handsAt = (tc: number) => handsFor(b, tc);
  const maxPlayerHands = Math.max(
    0,
    ...b.ramp.map((units, i) => (units > 0 ? handsFor(b, i) : 0)),
  );
  const maxSeats = Math.max(1, g.players + maxPlayerHands);
  const cut = Math.floor(n * g.penetration);
  const counts = new Map<number, number>();
  const sumTc = new Map<number, number>();
  const random = makeRandom(0x9e3779b9);
  let rounds = 0;
  for (let s = 0; s < shoes; s++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const t = deck[i];
      deck[i] = deck[j];
      deck[j] = t;
    }
    let pos = 0;
    let rc = 0;
    while (pos < cut && n - pos > maxSeats * 8 + 8) {
      const tc = rc / ((n - pos) / 52);
      const f = Math.max(-6, Math.min(10, Math.floor(tc + 1e-9)));
      counts.set(f, (counts.get(f) ?? 0) + 1);
      sumTc.set(f, (sumTc.get(f) ?? 0) + tc);
      rounds++;
      const playerHands = unitsFor(f) > 0 ? handsAt(f) : 0;
      // Keep cards flowing when heads-up and sitting out: use a shadow hand
      // so skipped rounds don't stretch low counts and shrink high-count time.
      const seats = Math.max(1, g.players + playerHands);
      const used = playRound(deck, pos, seats, g.h17);
      for (let k = pos; k < pos + used; k++) rc += tag(deck[k]);
      pos += used;
    }
  }
  const buckets: TcBucket[] = [...counts.keys()]
    .sort((x, y) => x - y)
    .map((tc) => {
      const c = counts.get(tc)!;
      const rawUnits = unitsFor(tc);
      const hands = rawUnits > 0 ? handsAt(tc) : 0;
      return {
        tc,
        freq: c / rounds,
        edge: base + EDGE_PER_TC * (sumTc.get(tc)! / c),
        units: hands > 0 ? rawUnits : 0,
        hands,
      };
    });
  let ev = 0;
  let varSum = 0;
  let betSum = 0;
  let played = 0;
  for (const k of buckets) {
    const bet = k.units * b.unit; // per hand
    const h = k.hands;
    const totalBet = h * bet;
    ev += k.freq * k.edge * totalBet;
    varSum +=
      k.freq *
      (VARIANCE_PER_HAND * h + HANDS_COVARIANCE * h * (h - 1)) *
      bet *
      bet;
    betSum += k.freq * totalBet;
    if (h > 0) played += k.freq;
  }
  const sd = Math.sqrt(varSum);
  const ror =
    ev <= 0 ? 1 : Math.min(1, Math.exp((-2 * ev * b.bankroll) / varSum));
  return {
    base,
    buckets,
    evPerRound: ev,
    sdPerRound: sd,
    evPerHour: ev * b.roundsPerHour,
    sdPerHour: sd * Math.sqrt(b.roundsPerHour),
    avgBet: played ? betSum / played : 0,
    playedShare: played,
    advantage: betSum ? ev / betSum : 0,
    ror,
    n0: ev > 0 ? varSum / (ev * ev * b.roundsPerHour) : Infinity,
  };
}
