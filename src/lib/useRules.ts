"use client";

import { useSettings } from "./persist";
import { DEFAULT_RULES, type Rules } from "./rules";

/** Table rules shared by every trainer, saved in this browser. */
export function useRules(): [Rules, (r: Partial<Rules>) => void] {
  return useSettings("cct-rules", DEFAULT_RULES);
}
