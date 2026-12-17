export const SUITS = ["S", "H", "D", "C"] as const;
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;

export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];
export interface Card {
  rank: Rank;
  suit: Suit;
}

/** Blackjack value of a single card. Aces count as 11 here; hand totals soften them. */
export function cardValue(rank: Rank): number {
  if (rank === "A") return 11;
  if (rank === "J" || rank === "Q" || rank === "K") return 10;
  return Number(rank);
}

/** Hi-Lo tag: 2-6 = +1, 7-9 = 0, 10-A = -1. */
export function hiLo(rank: Rank): number {
  const v = cardValue(rank);
  if (v >= 2 && v <= 6) return 1;
  if (v >= 7 && v <= 9) return 0;
  return -1;
}

export function randomInt(n: number): number {
  return Math.floor(Math.random() * n);
}

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function buildShoe(decks: number): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) for (const rank of RANKS) cards.push({ rank, suit });
  }
  return shuffle(cards);
}

/** A random card from an infinite deck. */
export function randomCard(): Card {
  return { rank: RANKS[randomInt(13)], suit: SUITS[randomInt(4)] };
}

/** A random card of a given blackjack value (2-11), random suit and face for tens. */
export function cardOfValue(value: number): Card {
  const suit = SUITS[randomInt(4)];
  if (value === 11 || value === 1) return { rank: "A", suit };
  if (value === 10) return { rank: (["10", "J", "Q", "K"] as const)[randomInt(4)], suit };
  return { rank: String(value) as Rank, suit };
}

export interface HandInfo {
  total: number;
  soft: boolean;
  isPair: boolean;
  pairValue: number | null;
  blackjack: boolean;
  bust: boolean;
}

export function handInfo(cards: Card[]): HandInfo {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardValue(c.rank);
    if (c.rank === "A") aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  const isPair = cards.length === 2 && cardValue(cards[0].rank) === cardValue(cards[1].rank);
  return {
    total,
    soft: aces > 0,
    isPair,
    pairValue: isPair ? cardValue(cards[0].rank) : null,
    blackjack: cards.length === 2 && total === 21,
    bust: total > 21,
  };
}

/** Short label for a starting hand, e.g. "Hard 16", "Soft 18", "8,8". */
export function handLabel(cards: Card[]): string {
  const h = handInfo(cards);
  if (h.isPair) return h.pairValue === 11 ? "A,A" : `${h.pairValue},${h.pairValue}`;
  return `${h.soft ? "Soft" : "Hard"} ${h.total}`;
}

export function upLabel(v: number): string {
  return v === 11 ? "A" : String(v);
}
