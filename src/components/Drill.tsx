"use client";

import {
  ArrowRight,
  RotateCcw,
  Settings2,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Card, cardValue, handInfo, hiLo, randomCard } from "@/lib/cards";
import { signed } from "@/lib/deviations";
import { ACTION_NAMES, type Action, type Allowed } from "@/lib/strategy";
import { ActionButtons, ActionIcon } from "./ActionButtons";
import { CardRow, PlayingCard } from "./PlayingCard";

export interface Question {
  player: Card[];
  up: Card;
  /** Running count and decks left, for count drills. */
  rc?: number;
  decks?: number;
  askInsurance?: boolean;
}

export type CountView = "tc" | "rc";

/** What a finished drill reports, for saving to the history. */
export interface DrillResult {
  hands: number;
  decisions: number;
  correct: number;
  retry: boolean;
  missed: {
    player: Card[];
    up: Card;
    picked: string;
    correct: string;
    count?: string;
  }[];
}

export interface Rules4Drill {
  /** The right play, given the hand, the allowed plays and the true count (if counting). */
  answer: (
    cards: Card[],
    up: number,
    allowed: Allowed,
    tc: number,
  ) => { action: Action; why?: string };
  allowed: (
    cards: Card[],
    ctx: { afterSplit: boolean; splitsLeft: boolean },
  ) => Allowed;
  insurance?: (tc: number) => boolean;
}

interface Decision {
  q: Question;
  player: Card[];
  up: Card;
  picked: Action | "I" | "NI";
  correct: Action | "I" | "NI";
  ok: boolean;
  why?: string;
  count?: string;
}

interface HandState {
  cards: Card[];
  fromSplit: boolean;
}

interface Play {
  q: Question;
  hands: HandState[];
  active: number;
  rc: number;
  step: "insurance" | "play";
}

function countText(rc: number, decks: number, view: CountView) {
  return view === "tc"
    ? `TC ${signed(rc / decks, 1)}`
    : `RC ${signed(rc)} · ${decks} decks`;
}

function newPlay(q: Question): Play {
  return {
    q,
    hands: [{ cards: q.player, fromSplit: false }],
    active: 0,
    rc: q.rc ?? 0,
    step: q.askInsurance ? "insurance" : "play",
  };
}

function handOver(h: HandState) {
  if (h.fromSplit && h.cards[0].rank === "A" && h.cards.length >= 2)
    return true;
  return handInfo(h.cards).total >= 21;
}

/**
 * Runs a drill of `count` hands. Each hand is played to the end; every
 * decision is checked and corrected on the spot (the hand then continues
 * with the right play). Shows a score and the missed decisions at the end.
 */
export function Drill({
  count,
  makeQuestion,
  logic,
  view,
  onExit,
  onFinish,
}: {
  count: number;
  makeQuestion: () => Question;
  logic: Rules4Drill;
  view?: CountView;
  onExit: () => void;
  /** Called once when the last hand is done. */
  onFinish?: (r: DrillResult) => void;
}) {
  const [play, setPlay] = useState<Play>(() => newPlay(makeQuestion()));
  const [handsDone, setHandsDone] = useState(0);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [pending, setPending] = useState<{
    d: Decision;
    apply: () => void;
  } | null>(null);
  const [retry, setRetry] = useState<Question[] | null>(null);
  const reported = useRef(false);

  const total = retry ? retry.length : count;
  const finished = handsDone >= total;
  const counting = play.q.decks !== undefined;
  const decks = play.q.decks ?? 1;
  const tc = play.rc / decks;
  const up = cardValue(play.q.up.rank);
  const hand = play.hands[play.active];
  const isSplit = play.hands.length > 1;

  const nextQuestion = useCallback(() => {
    const done = handsDone + 1;
    setHandsDone(done);
    if (done < total) setPlay(newPlay(retry ? retry[done] : makeQuestion()));
  }, [handsDone, total, retry, makeQuestion]);

  /** Applies a play to the current hand and moves on. */
  const apply = useCallback(
    (a: Action) => {
      const p: Play = {
        ...play,
        hands: play.hands.map((h) => ({ ...h, cards: [...h.cards] })),
      };
      const h = p.hands[p.active];
      const draw = () => {
        const c = randomCard();
        p.rc += hiLo(c.rank);
        return c;
      };
      let over = false;
      if (a === "S" || a === "R") over = true;
      else if (a === "H") {
        h.cards.push(draw());
        over = handOver(h);
      } else if (a === "D") {
        h.cards.push(draw());
        over = true;
      } else if (a === "P") {
        const second: HandState = { cards: [h.cards.pop()!], fromSplit: true };
        h.fromSplit = true;
        h.cards.push(draw());
        p.hands.splice(p.active + 1, 0, second);
        over = handOver(h);
      }
      if (over) {
        let next = p.active + 1;
        while (next < p.hands.length) {
          const nh = p.hands[next];
          // A split hand only gets its second card when its turn starts.
          if (nh.cards.length === 1) nh.cards.push(draw());
          if (!handOver(nh)) break;
          next++;
        }
        if (next >= p.hands.length) {
          // Hand finished: straight to the next one, no pause.
          nextQuestion();
          return;
        }
        p.active = next;
      }
      setPlay(p);
    },
    [play, nextQuestion],
  );

  /** Logs a decision. A right one is played at once; a wrong one waits on the correction screen. */
  const record = (d: Decision, then: () => void) => {
    setDecisions((ds) => [...ds, d]);
    if (d.ok) then();
    else setPending({ d, apply: then });
  };

  const allowed = logic.allowed(hand.cards, {
    afterSplit: hand.fromSplit,
    splitsLeft: play.hands.length < 4,
  });
  const handActive = !handOver(hand) && play.step === "play";

  const onPlay = useCallback(
    (a: Action) => {
      if (pending || !handActive) return;
      const right = logic.answer(hand.cards, up, allowed, tc);
      record(
        {
          q: play.q,
          player: [...hand.cards],
          up: play.q.up,
          picked: a,
          correct: right.action,
          ok: a === right.action,
          why: right.why,
          count: counting ? countText(play.rc, decks, view ?? "tc") : undefined,
        },
        () => apply(right.action),
      );
    },
    [
      pending,
      handActive,
      hand,
      up,
      allowed,
      tc,
      apply,
      play,
      counting,
      decks,
      view,
      logic,
    ],
  );

  const onInsurance = (take: boolean) => {
    if (pending) return;
    const right = !!logic.insurance?.(tc);
    record(
      {
        q: play.q,
        player: [...hand.cards],
        up: play.q.up,
        picked: take ? "I" : "NI",
        correct: right ? "I" : "NI",
        ok: take === right,
        why: right ? "Insure at +3 and above" : "Insure only at +3 and above",
        count: counting ? countText(play.rc, decks, view ?? "tc") : undefined,
      },
      () => setPlay((p) => ({ ...p, step: "play" })),
    );
  };

  const next = useCallback(() => {
    if (!pending || pending.d.ok) return;
    const then = pending.apply;
    setPending(null);
    then();
  }, [pending]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next]);

  useEffect(() => {
    if (!finished || reported.current) return;
    reported.current = true;
    onFinish?.({
      hands: total,
      decisions: decisions.length,
      correct: decisions.filter((d) => d.ok).length,
      retry: retry !== null,
      missed: decisions
        .filter((d) => !d.ok)
        .map((d) => ({
          player: d.player,
          up: d.up,
          picked: d.picked,
          correct: d.correct,
          count: d.count,
        })),
    });
  }, [finished, total, decisions, retry, onFinish]);

  const restart = (list: Question[] | null) => {
    reported.current = false;
    setRetry(list);
    setPlay(newPlay(list ? list[0] : makeQuestion()));
    setHandsDone(0);
    setDecisions([]);
    setPending(null);
  };

  if (finished) {
    const right = decisions.filter((d) => d.ok).length;
    const missed = decisions.filter((d) => !d.ok);
    const pct = decisions.length
      ? Math.round((right / decisions.length) * 100)
      : 100;
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="panel flex flex-col items-center gap-2 py-8">
          <div
            className={`text-6xl font-bold ${pct >= 90 ? "text-emerald-400" : pct >= 70 ? "text-amber-300" : "text-rose-400"}`}
          >
            {pct}%
          </div>
          <div className="text-white/60">
            {right} of {decisions.length} decisions over {total} hands
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              className="btn-primary"
              onClick={() => restart(null)}
              title="New drill"
            >
              <RotateCcw className="size-4" /> Again
            </button>
            {missed.length > 0 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => restart([...new Set(missed.map((m) => m.q))])}
                title="Replay the hands you missed"
              >
                <RotateCcw className="size-4" /> Missed
              </button>
            )}
            <button
              type="button"
              className="btn-ghost"
              onClick={onExit}
              title="Settings"
            >
              <Settings2 className="size-4" />
            </button>
          </div>
        </div>
        {missed.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {missed.map((m, i) => (
              <div
                key={i}
                className="felt flex flex-col items-center gap-3 rounded-2xl p-4"
              >
                {m.count && (
                  <div className="rounded-lg bg-black/40 px-3 py-1 font-mono text-sm">
                    {m.count}
                  </div>
                )}
                <PlayingCard card={m.up} size="md" />
                <CardRow cards={m.player} size="md" />
                <div className="flex items-center gap-2">
                  <Badge a={m.picked} tone="bad" />
                  <ArrowRight className="size-4 text-white/40" />
                  <Badge a={m.correct} tone="good" />
                </div>
                {m.why && (
                  <div className="text-center text-xs text-white/60">
                    {m.why}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-3 text-sm text-white/60">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full bg-emerald-500 transition-all"
            style={{ width: `${(handsDone / total) * 100}%` }}
          />
        </div>
        <span className="font-mono">
          {handsDone + 1}/{total}
        </span>
        <span className="font-mono text-emerald-300">
          {decisions.filter((d) => d.ok).length}
        </span>
        <span className="font-mono text-rose-300">
          {decisions.filter((d) => !d.ok).length}
        </span>
      </div>

      <div className="felt flex min-h-96 flex-col items-center justify-center gap-4 rounded-4xl p-4 sm:gap-6 sm:p-6">
        {counting && (
          <div className="rounded-xl bg-black/40 px-4 py-2 font-mono text-lg">
            {countText(play.rc, decks, view ?? "tc")}
          </div>
        )}
        <PlayingCard card={play.q.up} size="lg" />
        <div
          className={
            isSplit ? "grid grid-cols-2 gap-2 sm:gap-4" : "flex justify-center"
          }
        >
          {play.hands.map((h, i) => (
            <div
              key={i}
              className={`flex justify-center rounded-xl p-1 ${isSplit && i === play.active ? "ring-2 ring-amber-300" : ""}`}
            >
              <CardRow cards={h.cards} size={isSplit ? "split" : "lg"} />
            </div>
          ))}
        </div>
        <div className="h-8">
          {pending && !pending.d.ok && (
            <div className="flex items-center gap-2 text-lg font-semibold text-rose-200">
              <Badge a={pending.d.correct} tone="good" />
            </div>
          )}
        </div>
      </div>

      {play.step === "insurance" ? (
        <div className="flex justify-center gap-3">
          <InsButton
            take
            onClick={() => onInsurance(true)}
            highlight={pending?.d.correct === "I"}
          />
          <InsButton
            take={false}
            onClick={() => onInsurance(false)}
            highlight={pending?.d.correct === "NI"}
          />
        </div>
      ) : (
        <ActionButtons
          onPick={onPlay}
          enabled={{
            H: true,
            S: true,
            D: allowed.double,
            P: allowed.split,
            R: allowed.surrender,
          }}
          correct={pending ? (pending.d.correct as Action) : null}
          picked={pending ? (pending.d.picked as Action) : null}
          disabled={!!pending || !handActive}
        />
      )}

      {pending && !pending.d.ok && (
        <div className="flex flex-col items-center gap-2">
          {pending.d.why && (
            <div className="text-sm text-white/60">{pending.d.why}</div>
          )}
          <button
            type="button"
            className="btn-primary"
            onClick={next}
            title="Next (Enter)"
          >
            <ArrowRight className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
}

function InsButton({
  take,
  onClick,
  highlight,
}: {
  take: boolean;
  onClick: () => void;
  highlight?: boolean;
}) {
  const Icon = take ? ShieldCheck : ShieldX;
  return (
    <button
      type="button"
      title={take ? "Take insurance" : "No insurance"}
      onClick={onClick}
      className={`flex size-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 ${highlight ? "border-emerald-300 bg-emerald-600" : "border-white/15 bg-white/10 hover:bg-white/20"}`}
    >
      <Icon className="size-8" />
      <span className="text-[10px] font-semibold tracking-wider uppercase opacity-70">
        {take ? "Insure" : "No"}
      </span>
    </button>
  );
}

export function Badge({ a, tone }: { a: Action | "I" | "NI"; tone: "good" | "bad" }) {
  const cls = tone === "good" ? "bg-emerald-600" : "bg-rose-600/80";
  if (a === "I" || a === "NI") {
    const Icon = a === "I" ? ShieldCheck : ShieldX;
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold ${cls}`}
      >
        <Icon className="size-4" /> {a === "I" ? "Insure" : "No insurance"}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold ${cls}`}
    >
      <ActionIcon action={a} /> {ACTION_NAMES[a]}
    </span>
  );
}
