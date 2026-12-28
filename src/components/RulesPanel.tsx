"use client";

import { Settings } from "lucide-react";
import { useState } from "react";
import { rulesLabel } from "@/lib/rules";
import { useRules } from "@/lib/useRules";

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${on ? "bg-emerald-600 text-white" : "bg-white/10 text-white/60"}`}
    >
      {label}
    </button>
  );
}

/** Gear button in the header that edits the table rules every trainer uses. */
export function RulesPanel() {
  const [rules, setRules] = useRules();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-mono text-white/80 hover:bg-white/20"
        title="Table rules"
      >
        <Settings className="size-4" />
        <span className="hidden sm:inline">{rulesLabel(rules)}</span>
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] space-y-3 rounded-xl border border-white/10 bg-zinc-900 p-4 shadow-2xl">
          <div>
            <div className="mb-1 text-xs uppercase tracking-wider text-white/50">Decks</div>
            <div className="flex gap-1">
              {[1, 2, 4, 6, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRules({ decks: n })}
                  className={`flex-1 rounded-lg py-1.5 text-sm font-semibold ${rules.decks === n ? "bg-emerald-600" : "bg-white/10 text-white/60"}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Toggle on={rules.h17} onChange={(v) => setRules({ h17: v })} label={rules.h17 ? "H17" : "S17"} />
            <Toggle on={rules.das} onChange={(v) => setRules({ das: v })} label="DAS" />
            <Toggle on={rules.surrender} onChange={(v) => setRules({ surrender: v })} label="Surrender" />
          </div>
          <p className="text-xs text-white/50">
            Strategy is the multi-deck chart, with Hi-Lo true count indices. Rules are saved in this browser.
          </p>
        </div>
      )}
    </div>
  );
}
