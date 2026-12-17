"use client";

import { Play } from "lucide-react";
import { useCallback, useState } from "react";
import { Drill, type Question } from "@/components/Drill";
import { cardOfValue, cardValue, randomCard, randomInt } from "@/lib/cards";
import { LEVELS, type Level, deviationTitle, deviationsFor, indexAction, indexLabel, takeInsurance } from "@/lib/deviations";
import { cardsFor, randomHand } from "@/lib/hands";
import type { Rules } from "@/lib/rules";
import { ACTION_NAMES, allowedFor } from "@/lib/strategy";
import { useRules } from "@/lib/useRules";

type CountMode = "tc" | "rc";
const COUNTS = [10, 20, 30, 50];

/** Running count and decks remaining (half-deck steps) that floor to the wanted true count. */
function rcFor(tc: number, r: Rules): { rc: number; decks: number; tc: number } {
  const steps: number[] = [];
  for (let x = Math.min(1, r.decks / 2); x <= r.decks - 0.5; x += 0.5) steps.push(x);
  const decks = steps[randomInt(steps.length)];
  const lo = Math.ceil(tc * decks);
  const hi = Math.ceil((tc + 1) * decks) - 1;
  const rc = hi >= lo ? lo + randomInt(hi - lo + 1) : lo;
  return { rc, decks, tc: Math.floor(rc / decks) };
}

export function DeviationTrainer() {
  const [rules] = useRules();
  const [level, setLevel] = useState<Level>("easy");
  const [mode, setMode] = useState<CountMode>("tc");
  const [count, setCount] = useState(20);
  const [focus, setFocus] = useState(true);
  const [running, setRunning] = useState(false);

  const makeQuestion = useCallback((): Question => {
    const devs = deviationsFor(level, rules);
    let player;
    let up;
    let tc: number;
    if (focus && Math.random() < 0.75) {
      const dev = devs[randomInt(devs.length)];
      if (dev.kind === "insurance") {
        player = randomHand(["hard", "soft"]);
        up = cardOfValue(11);
      } else {
        player = cardsFor(dev.kind, dev.total);
        up = cardOfValue(dev.up);
      }
      tc = dev.index + randomInt(7) - 3;
    } else {
      player = randomHand(["hard", "soft", "pair"]);
      up = randomCard();
      tc = randomInt(11) - 3;
    }
    let info: string;
    if (mode === "tc") {
      info = `TC ${indexLabel(tc)}`;
    } else {
      const x = rcFor(tc, rules);
      tc = x.tc;
      info = `RC ${indexLabel(x.rc)} · ${x.decks} decks left`;
    }
    return { player, up, tc, info, askInsurance: up.rank === "A" };
  }, [level, rules, focus, mode]);

  const answer = useCallback(
    (q: Question) => {
      const tc = q.tc ?? 0;
      const up = cardValue(q.up.rank);
      const res = indexAction(q.player, up, rules, tc, level);
      const why = res.deviation
        ? `Index: ${deviationTitle(res.deviation)}, ${ACTION_NAMES[res.deviation.action as keyof typeof ACTION_NAMES]} at ${indexLabel(res.deviation.index)} (TC ${indexLabel(tc)})`
        : `Basic strategy (TC ${indexLabel(tc)})`;
      return { action: res.action, insurance: takeInsurance(tc, level, rules), why };
    },
    [rules, level],
  );
  const allowed = useCallback((q: Question) => allowedFor(q.player, rules), [rules]);

  if (running) {
    return <Drill count={count} makeQuestion={makeQuestion} answer={answer} allowed={allowed} onExit={() => setRunning(false)} />;
  }

  const chip = (on: boolean) => `chip ${on ? "bg-emerald-600" : "bg-white/10 text-white/60"}`;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-bold">Deviation drills</h1>
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm text-white/50">Chart</span>
          {LEVELS.map((l) => (
            <button key={l} type="button" onClick={() => setLevel(l)} className={chip(level === l)}>
              {l[0].toUpperCase() + l.slice(1)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm text-white/50">You see</span>
          <button type="button" onClick={() => setMode("tc")} className={chip(mode === "tc")}>
            True count
          </button>
          <button type="button" onClick={() => setMode("rc")} className={chip(mode === "rc")}>
            Running count + decks
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm text-white/50">Hands</span>
          {COUNTS.map((n) => (
            <button key={n} type="button" onClick={() => setCount(n)} className={chip(count === n)}>
              {n}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm text-white/50">Hands dealt</span>
          <button type="button" onClick={() => setFocus(true)} className={chip(focus)}>
            Mostly index hands
          </button>
          <button type="button" onClick={() => setFocus(false)} className={chip(!focus)}>
            Random
          </button>
        </div>
        <button type="button" className="btn-primary" onClick={() => setRunning(true)}>
          <Play className="size-4" /> Start
        </button>
        <p className="text-xs text-white/40">
          True count = running count ÷ decks left, rounded down. Dealer aces ask about insurance first.
        </p>
      </div>
    </div>
  );
}
