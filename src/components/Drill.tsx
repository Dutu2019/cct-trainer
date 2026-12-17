"use client";

import { ArrowRight, Check, RotateCcw, ShieldCheck, ShieldX, X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { type Card, cardValue, handLabel } from "@/lib/cards";
import { ACTION_NAMES, type Action, type Allowed } from "@/lib/strategy";
import { ActionButtons, ActionIcon } from "./ActionButtons";
import { CardRow, PlayingCard } from "./PlayingCard";

export interface Question {
  player: Card[];
  up: Card;
  /** Extra info shown above the hand (e.g. the count). */
  info?: ReactNode;
  /** Ask the insurance question before the play. */
  askInsurance?: boolean;
  /** Floored true count for the hand, when the drill uses one. */
  tc?: number;
}

export interface Answer {
  action: Action;
  insurance?: boolean;
  /** Short reason shown on a miss, e.g. "Index play: stand at +0". */
  why?: string;
}

interface Result {
  q: Question;
  kind: "play" | "insurance";
  picked: string;
  correct: string;
  ok: boolean;
  why?: string;
}

const AUTO_NEXT_MS = 550;

function Feedback({ ok, text }: { ok: boolean; text?: string }) {
  return (
    <div className={`flex items-center justify-center gap-2 text-lg font-semibold ${ok ? "text-emerald-300" : "text-rose-300"}`}>
      {ok ? <Check className="size-6" /> : <X className="size-6" />}
      {text}
    </div>
  );
}

/**
 * Runs a drill of `count` hands. Corrects each answer right away and shows a
 * score with the missed hands at the end.
 */
export function Drill({
  count,
  makeQuestion,
  answer,
  allowed,
  onExit,
}: {
  count: number;
  makeQuestion: () => Question;
  answer: (q: Question) => Answer;
  allowed: (q: Question) => Allowed;
  onExit: () => void;
}) {
  const [queue, setQueue] = useState<Question[]>(() => [makeQuestion()]);
  const [step, setStep] = useState<"insurance" | "play">(() => (queue[0].askInsurance ? "insurance" : "play"));
  const [results, setResults] = useState<Result[]>([]);
  const [pending, setPending] = useState<Result | null>(null);
  const [retryList, setRetryList] = useState<Question[] | null>(null);

  const total = retryList ? retryList.length : count;
  const index = queue.length - 1;
  const q = queue[index];
  const done = results.filter((r) => r.kind === "play").length >= total && !pending;

  const advance = useCallback(
    (res: Result) => {
      setPending(null);
      if (res.kind === "insurance") {
        setStep("play");
        return;
      }
      const played = queue.length;
      if (played >= total) return;
      const next = retryList ? retryList[played] : makeQuestion();
      setQueue((qq) => [...qq, next]);
      setStep(next.askInsurance ? "insurance" : "play");
    },
    [queue.length, total, retryList, makeQuestion],
  );

  const record = useCallback(
    (res: Result) => {
      setResults((r) => [...r, res]);
      if (res.ok) {
        setPending(res);
        setTimeout(() => advance(res), AUTO_NEXT_MS);
      } else {
        setPending(res);
      }
    },
    [advance],
  );

  const onPlay = useCallback(
    (a: Action) => {
      if (pending) return;
      const ans = answer(q);
      record({ q, kind: "play", picked: a, correct: ans.action, ok: a === ans.action, why: ans.why });
    },
    [pending, answer, q, record],
  );

  const onInsurance = (take: boolean) => {
    if (pending) return;
    const ans = answer(q);
    const right = !!ans.insurance;
    record({
      q,
      kind: "insurance",
      picked: take ? "Insure" : "No insurance",
      correct: right ? "Insure" : "No insurance",
      ok: take === right,
      why: right ? "Take insurance at true count +3 or higher" : "Insurance only at true count +3 or higher",
    });
  };

  useEffect(() => {
    if (!pending || pending.ok) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        advance(pending);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, advance]);

  const restart = (list: Question[] | null) => {
    const first = list ? list[0] : makeQuestion();
    setRetryList(list);
    setQueue([first]);
    setStep(first.askInsurance ? "insurance" : "play");
    setResults([]);
    setPending(null);
  };

  if (done) {
    const plays = results.filter((r) => r.kind === "play");
    const all = results;
    const right = all.filter((r) => r.ok).length;
    const missed = all.filter((r) => !r.ok);
    const pct = Math.round((right / all.length) * 100);
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="panel flex flex-col items-center gap-2 py-8">
          <div className={`text-6xl font-bold ${pct >= 90 ? "text-emerald-400" : pct >= 70 ? "text-amber-300" : "text-rose-400"}`}>{pct}%</div>
          <div className="text-white/60">
            {right} / {all.length} correct over {plays.length} hands
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn-primary" onClick={() => restart(null)} title="New drill">
              <RotateCcw className="size-4" /> Again
            </button>
            {missed.length > 0 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => restart(Array.from(new Set(missed.map((m) => m.q))))}
                title="Replay only the hands you missed"
              >
                <X className="size-4" /> Retry missed
              </button>
            )}
            <button type="button" className="btn-ghost" onClick={onExit} title="Settings">
              Settings
            </button>
          </div>
        </div>
        {missed.length > 0 && (
          <div className="panel space-y-2">
            <h2 className="font-semibold">Missed</h2>
            <div className="divide-y divide-white/10">
              {missed.map((m, i) => (
                <div key={i} className="flex flex-wrap items-center gap-4 py-3">
                  <div className="flex items-center gap-2">
                    <PlayingCard card={m.q.up} size="sm" />
                    <span className="text-white/40">vs</span>
                    <CardRow cards={m.q.player} size="sm" />
                  </div>
                  <div className="min-w-24 text-sm">
                    <div className="font-mono">{handLabel(m.q.player)} v {cardValue(m.q.up.rank) === 11 ? "A" : cardValue(m.q.up.rank)}</div>
                    {m.q.info && <div className="text-xs text-white/50">{m.q.info}</div>}
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <span className="flex items-center gap-1 text-rose-300">
                      <X className="size-4" /> {m.kind === "play" ? <ActionLabel a={m.picked as Action} /> : m.picked}
                    </span>
                    <ArrowRight className="size-4 text-white/30" />
                    <span className="flex items-center gap-1 text-emerald-300">
                      <Check className="size-4" /> {m.kind === "play" ? <ActionLabel a={m.correct as Action} /> : m.correct}
                    </span>
                  </div>
                  {m.why && <div className="w-full text-xs text-white/50">{m.why}</div>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const playsDone = results.filter((r) => r.kind === "play").length;
  const a = allowed(q);
  const correctPlay = pending && pending.kind === "play" ? (pending.correct as Action) : null;
  const pickedPlay = pending && pending.kind === "play" ? (pending.picked as Action) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-3 text-sm text-white/60">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(playsDone / total) * 100}%` }} />
        </div>
        <span className="font-mono">
          {Math.min(playsDone + 1, total)}/{total}
        </span>
        <span className="flex items-center gap-1 text-emerald-300">
          <Check className="size-4" />
          {results.filter((r) => r.ok).length}
        </span>
        <span className="flex items-center gap-1 text-rose-300">
          <X className="size-4" />
          {results.filter((r) => !r.ok).length}
        </span>
      </div>

      <div className="felt flex min-h-80 flex-col items-center justify-center gap-6 rounded-[2rem] p-6">
        {q.info && <div className="rounded-xl bg-black/40 px-4 py-2 font-mono">{q.info}</div>}
        <PlayingCard card={q.up} size="lg" />
        <CardRow cards={q.player} size="lg" />
        <div className="h-8">
          {pending && <Feedback ok={pending.ok} text={pending.ok ? undefined : pending.kind === "play" ? ACTION_NAMES[pending.correct as Action] : pending.correct} />}
        </div>
      </div>

      {step === "insurance" ? (
        <div className="flex justify-center gap-3">
          <button
            type="button"
            title="Take insurance"
            onClick={() => onInsurance(true)}
            className={`flex size-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 ${pending?.correct === "Insure" ? "border-emerald-300 bg-emerald-600" : "border-white/15 bg-white/10 hover:bg-white/20"}`}
          >
            <ShieldCheck className="size-8" />
            <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">Insure</span>
          </button>
          <button
            type="button"
            title="No insurance"
            onClick={() => onInsurance(false)}
            className={`flex size-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 ${pending?.correct === "No insurance" ? "border-emerald-300 bg-emerald-600" : "border-white/15 bg-white/10 hover:bg-white/20"}`}
          >
            <ShieldX className="size-8" />
            <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">No</span>
          </button>
        </div>
      ) : (
        <ActionButtons
          onPick={onPlay}
          enabled={{ H: true, S: true, D: a.double, P: a.split, R: a.surrender }}
          correct={correctPlay}
          picked={pickedPlay}
          disabled={!!pending}
        />
      )}

      {pending && !pending.ok && (
        <div className="flex flex-col items-center gap-2">
          {pending.why && <div className="text-sm text-white/60">{pending.why}</div>}
          <button type="button" className="btn-primary" onClick={() => advance(pending)} title="Next (Enter)">
            <ArrowRight className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
}

function ActionLabel({ a }: { a: Action }) {
  return (
    <span className="inline-flex items-center gap-1">
      <ActionIcon action={a} /> {ACTION_NAMES[a]}
    </span>
  );
}
