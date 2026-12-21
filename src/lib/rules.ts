export interface Rules {
  decks: number;
  /** Dealer hits soft 17. */
  h17: boolean;
  /** Double after split allowed. */
  das: boolean;
  /** Late surrender allowed. */
  surrender: boolean;
}

export const DEFAULT_RULES: Rules = {
  decks: 6,
  h17: false,
  das: true,
  surrender: true,
};

export function rulesLabel(r: Rules): string {
  return `${r.decks}D ${r.h17 ? "H17" : "S17"} ${r.das ? "DAS" : "NDAS"} ${r.surrender ? "LS" : "NS"}`;
}
