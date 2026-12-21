import { type Card, cardOfValue, cardValue, randomCard, randomInt } from "./cards";
import type { DevKind } from "./deviations";

export type HandType = "hard" | "soft" | "pair";

/** Two cards for a hand of the given kind. For hard totals, picks a natural split of the total. */
export function cardsFor(kind: DevKind | HandType, total: number): Card[] {
  if (kind === "pair") return [cardOfValue(total), cardOfValue(total)];
  if (kind === "soft") return [cardOfValue(11), cardOfValue(total - 11)];
  // hard: two non-ace cards, not a pair, summing to total
  const options: [number, number][] = [];
  for (let a = 2; a <= 10; a++) {
    const b = total - a;
    if (b >= 2 && b <= 10 && a !== b && a <= b) options.push([a, b]);
  }
  if (options.length === 0) {
    // 4 is only 2+2; play it as the pair
    const half = Math.floor(total / 2);
    return [cardOfValue(half), cardOfValue(total - half)];
  }
  const [a, b] = options[randomInt(options.length)];
  return randomInt(2) ? [cardOfValue(a), cardOfValue(b)] : [cardOfValue(b), cardOfValue(a)];
}

/** A random starting hand of one of the given types, dealt from an infinite deck. */
export function randomHand(types: HandType[]): Card[] {
  const t = types[randomInt(types.length)];
  for (;;) {
    const a = randomCard();
    const b = randomCard();
    const va = cardValue(a.rank);
    const vb = cardValue(b.rank);
    const isPair = va === vb;
    const hasAce = va === 11 || vb === 11;
    if (t === "pair" && isPair) return [a, b];
    if (t === "soft" && hasAce && !isPair && va + vb !== 21) return [a, b];
    if (t === "hard" && !hasAce && !isPair) return [a, b];
  }
}
