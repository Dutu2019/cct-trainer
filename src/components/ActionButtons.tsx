"use client";

import { ChevronsUp, Flag, Hand, Plus, Split, type LucideIcon } from "lucide-react";
import { useEffect } from "react";
import { ACTION_NAMES, type Action } from "@/lib/strategy";

export const ACTION_ICONS: Record<Action, LucideIcon> = {
  H: Plus,
  S: Hand,
  D: ChevronsUp,
  P: Split,
  R: Flag,
};

const KEYS: Record<string, Action> = { h: "H", s: "S", d: "D", p: "P", r: "R" };

export function ActionIcon({ action, className = "size-4" }: { action: Action; className?: string }) {
  const Icon = ACTION_ICONS[action];
  return <Icon className={className} aria-label={ACTION_NAMES[action]} />;
}

/** Icon buttons for the five plays, with H/S/D/P/R keyboard shortcuts. */
export function ActionButtons({
  onPick,
  enabled,
  correct,
  picked,
  disabled = false,
}: {
  onPick: (a: Action) => void;
  enabled: Record<Action, boolean>;
  /** After an answer: the right play, to highlight. */
  correct?: Action | null;
  picked?: Action | null;
  disabled?: boolean;
}) {
  useEffect(() => {
    if (disabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return;
      const a = KEYS[e.key.toLowerCase()];
      if (a && enabled[a]) onPick(a);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPick, enabled, disabled]);

  return (
    <div className="flex flex-wrap justify-center gap-1.5 sm:gap-3">
      {(Object.keys(ACTION_ICONS) as Action[]).map((a) => {
        const Icon = ACTION_ICONS[a];
        const isCorrect = correct === a;
        const isWrong = picked === a && correct && correct !== a;
        return (
          <button
            key={a}
            type="button"
            title={`${ACTION_NAMES[a]} (${a})`}
            disabled={disabled || !enabled[a]}
            onClick={() => onPick(a)}
            className={`group flex size-16 flex-col items-center justify-center gap-1 rounded-2xl border-2 text-white transition sm:size-20 ${
              isCorrect
                ? "border-emerald-300 bg-emerald-600"
                : isWrong
                  ? "border-rose-300 bg-rose-600"
                  : "border-white/15 bg-white/10 hover:bg-white/20"
            } ${(disabled || !enabled[a]) && !isCorrect && !isWrong ? "cursor-not-allowed opacity-30" : ""}`}
          >
            <Icon className="size-7 sm:size-8" />
            <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">{a}</span>
          </button>
        );
      })}
    </div>
  );
}
