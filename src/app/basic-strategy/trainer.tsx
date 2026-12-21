"use client";

import { Grid3x3, Play } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { BjaChart } from "@/components/BjaChart";
import { Drill, type DrillResult, type Question, type Rules4Drill } from "@/components/Drill";
import { SessionHistory } from "@/components/SessionHistory";
import { randomCard } from "@/lib/cards";
import { type HandType, randomHand } from "@/lib/hands";
import { saveSession } from "@/lib/history";
import { useSettings } from "@/lib/persist";
import { rulesLabel } from "@/lib/rules";
import { ACTION_NAMES, allowedFor, chartCode, resolveCode } from "@/lib/strategy";
import { useRules } from "@/lib/useRules";

const COUNTS = [10, 20, 30, 50];
const TYPES: { t: HandType; label: string }[] = [
  { t: "hard", label: "Hard" },
  { t: "soft", label: "Soft" },
  { t: "pair", label: "Pairs" },
];
const DEFAULTS = { count: 20, types: ["hard", "soft", "pair"] as HandType[], chart: false };

export function BasicStrategyTrainer() {
  const [rules] = useRules();
  const [s, set] = useSettings("cct-basic", DEFAULTS);
  const [running, setRunning] = useState(false);

  const makeQuestion = useCallback((): Question => ({ player: randomHand(s.types), up: randomCard() }), [s.types]);
  const logic = useMemo<Rules4Drill>(
    () => ({
      answer: (cards, up, allowed) => {
        const code = chartCode(cards, up, rules, allowed.split);
        const action = resolveCode(code, allowed);
        return { action, why: code.length > 1 ? `Chart: ${code}, so ${ACTION_NAMES[action].toLowerCase()}` : undefined };
      },
      allowed: (cards, ctx) => allowedFor(cards, rules, ctx),
    }),
    [rules],
  );

  const onFinish = useCallback(
    (r: DrillResult) =>
      void saveSession(
        "basic",
        {
          rules: rulesLabel(rules),
          hands: r.hands,
          decisions: r.decisions,
          correct: r.correct,
          missed: r.decisions - r.correct,
          pct: r.decisions ? r.correct / r.decisions : 1,
          retry: r.retry,
          types: s.types,
        },
        { missed: r.missed },
      ),
    [rules, s.types],
  );

  if (running) return <Drill count={s.count} makeQuestion={makeQuestion} logic={logic} onExit={() => setRunning(false)} onFinish={onFinish} />;

  const chip = (on: boolean) => `chip ${on ? "bg-emerald-600" : "bg-white/10 text-white/60"}`;
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <h1 className="text-2xl font-bold">Basic strategy drills</h1>
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-sm text-white/50">Hands</span>
          {COUNTS.map((n) => (
            <button key={n} type="button" onClick={() => set({ count: n })} className={chip(s.count === n)}>
              {n}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-sm text-white/50">Types</span>
          {TYPES.map(({ t, label }) => {
            const on = s.types.includes(t);
            return (
              <button
                key={t}
                type="button"
                onClick={() => set({ types: on ? (s.types.length > 1 ? s.types.filter((x) => x !== t) : s.types) : [...s.types, t] })}
                className={chip(on)}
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
          <button type="button" className={`btn-ghost ${s.chart ? "ring-2 ring-emerald-500" : ""}`} onClick={() => set({ chart: !s.chart })} title="Show the chart">
            <Grid3x3 className="size-4" /> Chart
          </button>
        </div>
        <p className="text-xs text-white/40">Keys: H hit, S stand, D double, P split, R surrender, Enter next.</p>
      </div>
      {s.chart && <BjaChart rules={rules} />}
      <SessionHistory kind="basic" />
    </div>
  );
}
