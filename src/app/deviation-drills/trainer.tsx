"use client";

import { Play } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { type CountView, Drill, type DrillResult, type Question, type Rules4Drill } from "@/components/Drill";
import { SessionHistory } from "@/components/SessionHistory";
import { cardOfValue, randomCard, randomInt } from "@/lib/cards";
import { LEVELS, LEVEL_LABEL, type Level, deviationTitle, deviationsFor, indexAction, takeInsurance } from "@/lib/deviations";
import { cardsFor, randomHand } from "@/lib/hands";
import { saveSession } from "@/lib/history";
import { useSettings } from "@/lib/persist";
import { type Rules, rulesLabel } from "@/lib/rules";
import { allowedFor } from "@/lib/strategy";
import { useRules } from "@/lib/useRules";

const COUNTS = [10, 20, 30, 50];
const DEFAULTS = { level: "easy" as Level, view: "tc" as CountView, count: 20, focus: true };

/** Decks left in half-deck steps, and a running count that lands near the wanted true count. */
function countFor(tc: number, r: Rules): { rc: number; decks: number } {
  const steps: number[] = [];
  for (let x = Math.min(1, r.decks / 2); x <= r.decks - 0.5; x += 0.5) steps.push(x);
  const decks = steps[randomInt(steps.length)];
  const lo = Math.ceil(tc * decks);
  const hi = Math.ceil((tc + 1) * decks) - 1;
  return { rc: hi >= lo ? lo + randomInt(hi - lo + 1) : lo, decks };
}

export function DeviationTrainer() {
  const [rules] = useRules();
  const [s, set] = useSettings("cct-devdrills", DEFAULTS);
  const [running, setRunning] = useState(false);

  const makeQuestion = useCallback((): Question => {
    const devs = deviationsFor(s.level, rules);
    let player;
    let up;
    let tc: number;
    if (s.focus && Math.random() < 0.75) {
      const dev = devs[randomInt(devs.length)];
      if (dev.kind === "insurance") {
        player = randomHand(["hard", "soft"]);
        up = cardOfValue(11);
      } else {
        player = cardsFor(dev.kind === "surrender" ? "hard" : dev.kind, dev.total);
        up = cardOfValue(dev.up);
      }
      tc = dev.index + randomInt(7) - 3;
    } else {
      player = randomHand(["hard", "soft", "pair"]);
      up = randomCard();
      tc = randomInt(11) - 3;
    }
    const { rc, decks } = countFor(tc, rules);
    return { player, up, rc, decks, askInsurance: up.rank === "A" };
  }, [s.level, s.focus, rules]);

  const logic = useMemo<Rules4Drill>(
    () => ({
      answer: (cards, up, allowed, tc) => {
        const res = indexAction(cards, up, rules, tc, s.level, allowed);
        return { action: res.action, why: res.deviation ? `Index: ${deviationTitle(res.deviation)}` : "Basic strategy" };
      },
      allowed: (cards, ctx) => allowedFor(cards, rules, ctx),
      insurance: (tc) => takeInsurance(tc, s.level, rules),
    }),
    [rules, s.level],
  );

  const onFinish = useCallback(
    (r: DrillResult) =>
      void saveSession(
        "deviations",
        {
          rules: rulesLabel(rules),
          hands: r.hands,
          decisions: r.decisions,
          correct: r.correct,
          missed: r.decisions - r.correct,
          pct: r.decisions ? r.correct / r.decisions : 1,
          retry: r.retry,
          level: s.level,
          view: s.view,
        },
        { missed: r.missed },
      ),
    [rules, s.level, s.view],
  );

  if (running) return <Drill count={s.count} makeQuestion={makeQuestion} logic={logic} view={s.view} onExit={() => setRunning(false)} onFinish={onFinish} />;

  const chip = (on: boolean) => `chip ${on ? "bg-emerald-600" : "bg-white/10 text-white/60"}`;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-bold">Deviation drills</h1>
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm text-white/50">Chart</span>
          {LEVELS.map((l) => (
            <button key={l} type="button" onClick={() => set({ level: l })} className={chip(s.level === l)}>
              {LEVEL_LABEL[l]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm text-white/50">You see</span>
          <button type="button" onClick={() => set({ view: "tc" })} className={chip(s.view === "tc")}>
            True count
          </button>
          <button type="button" onClick={() => set({ view: "rc" })} className={chip(s.view === "rc")}>
            Running count + decks
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm text-white/50">Hands</span>
          {COUNTS.map((n) => (
            <button key={n} type="button" onClick={() => set({ count: n })} className={chip(s.count === n)}>
              {n}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm text-white/50">Hands dealt</span>
          <button type="button" onClick={() => set({ focus: true })} className={chip(s.focus)}>
            Mostly index hands
          </button>
          <button type="button" onClick={() => set({ focus: false })} className={chip(!s.focus)}>
            Random
          </button>
        </div>
        <button type="button" className="btn-primary" onClick={() => setRunning(true)}>
          <Play className="size-4" /> Start
        </button>
        <p className="text-xs text-white/40">
          True count = running count ÷ decks left, rounded down. The count updates as cards come out. Dealer aces ask about insurance first.
        </p>
      </div>
      <SessionHistory kind="deviations" />
    </div>
  );
}
