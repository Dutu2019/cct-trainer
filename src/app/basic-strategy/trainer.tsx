"use client";

import { Grid3x3, Play } from "lucide-react";
import { useCallback, useState } from "react";
import { Drill, type Question } from "@/components/Drill";
import { StrategyChart } from "@/components/StrategyChart";
import { randomCard } from "@/lib/cards";
import { type HandType, randomHand } from "@/lib/hands";
import { ACTION_NAMES, allowedFor, basicAction, chartCode } from "@/lib/strategy";
import { cardValue } from "@/lib/cards";
import { useRules } from "@/lib/useRules";

const COUNTS = [10, 20, 30, 50];
const TYPES: { t: HandType; label: string }[] = [
  { t: "hard", label: "Hard" },
  { t: "soft", label: "Soft" },
  { t: "pair", label: "Pairs" },
];

export function BasicStrategyTrainer() {
  const [rules] = useRules();
  const [count, setCount] = useState(20);
  const [types, setTypes] = useState<HandType[]>(["hard", "soft", "pair"]);
  const [running, setRunning] = useState(false);
  const [showChart, setShowChart] = useState(false);

  const makeQuestion = useCallback((): Question => ({ player: randomHand(types), up: randomCard() }), [types]);
  const answer = useCallback(
    (q: Question) => {
      const up = cardValue(q.up.rank);
      const action = basicAction(q.player, up, rules);
      const code = chartCode(q.player, up, rules);
      return { action, why: code.length > 1 ? `Chart says ${code}: ${ACTION_NAMES[action]}` : undefined };
    },
    [rules],
  );
  const allowed = useCallback((q: Question) => allowedFor(q.player, rules), [rules]);

  if (running) {
    return <Drill count={count} makeQuestion={makeQuestion} answer={answer} allowed={allowed} onExit={() => setRunning(false)} />;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-bold">Basic strategy drills</h1>
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-sm text-white/50">Hands</span>
          {COUNTS.map((n) => (
            <button key={n} type="button" onClick={() => setCount(n)} className={`chip ${count === n ? "bg-emerald-600" : "bg-white/10 text-white/60"}`}>
              {n}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-sm text-white/50">Types</span>
          {TYPES.map(({ t, label }) => {
            const on = types.includes(t);
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTypes((ts) => (on ? (ts.length > 1 ? ts.filter((x) => x !== t) : ts) : [...ts, t]))}
                className={`chip ${on ? "bg-emerald-600" : "bg-white/10 text-white/60"}`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-primary" onClick={() => setRunning(true)}>
            <Play className="size-4" /> Start
          </button>
          <button type="button" className="btn-ghost" onClick={() => setShowChart((s) => !s)} title="Show the chart">
            <Grid3x3 className="size-4" /> Chart
          </button>
        </div>
        <p className="text-xs text-white/40">Keys: H hit, S stand, D double, P split, R surrender, Enter next.</p>
      </div>
      {showChart && (
        <div className="panel">
          <StrategyChart rules={rules} />
        </div>
      )}
    </div>
  );
}
