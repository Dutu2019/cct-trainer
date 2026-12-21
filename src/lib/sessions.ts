import type { Card } from "./cards";

export interface Mistake {
  what: "play" | "bet" | "insurance";
  player?: Card[];
  up?: Card;
  picked: string;
  correct: string;
  tc: number;
}
