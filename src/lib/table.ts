import { type Card, cardValue, handInfo } from "./cards";
import type { Rules } from "./rules";
import { basicAction } from "./strategy";

export type TableEvent =
  | { type: "deal"; seat: number; card: Card; hidden?: boolean; hand?: number }
  | { type: "reveal" };

/** Seat -1 is the dealer. */
export const DEALER = -1;

export function dealerShouldHit(cards: Card[], r: Rules): boolean {
  const h = handInfo(cards);
  if (h.total < 17) return true;
  return h.total === 17 && h.soft && r.h17;
}

/**
 * Plays a full round with every seat played by basic strategy (no splits or
 * surrenders, doubles take one card). Returns the dealing events in order and
 * how many cards were used.
 */
export function autoRound(shoe: Card[], pos: number, seats: number, r: Rules): { events: TableEvent[]; used: number } {
  const events: TableEvent[] = [];
  let p = pos;
  const draw = () => shoe[p++];
  const hands: Card[][] = Array.from({ length: seats }, () => []);
  const dealer: Card[] = [];
  for (let round = 0; round < 2; round++) {
    for (let s = 0; s < seats; s++) {
      const c = draw();
      hands[s].push(c);
      events.push({ type: "deal", seat: s, card: c });
    }
    const c = draw();
    dealer.push(c);
    events.push({ type: "deal", seat: DEALER, card: c, hidden: round === 1 });
  }
  const up = cardValue(dealer[0].rank);
  const dealerBJ = handInfo(dealer).blackjack;
  let anyLive = false;
  if (!dealerBJ) {
    for (let s = 0; s < seats; s++) {
      const h = hands[s];
      if (handInfo(h).blackjack) continue;
      for (;;) {
        const info = handInfo(h);
        if (info.total >= 21) break;
        const a = basicAction(h, up, r, { double: h.length === 2, split: false, surrender: false });
        if (a === "S") break;
        const c = draw();
        h.push(c);
        events.push({ type: "deal", seat: s, card: c });
        if (a === "D") break;
      }
      if (!handInfo(h).bust) anyLive = true;
    }
  }
  events.push({ type: "reveal" });
  if (anyLive) {
    while (dealerShouldHit(dealer, r)) {
      const c = draw();
      dealer.push(c);
      events.push({ type: "deal", seat: DEALER, card: c });
    }
  }
  return { events, used: p - pos };
}
