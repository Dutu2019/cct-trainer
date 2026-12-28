"use client";

import { ArrowRight, Check, Diff, Eye, EyeOff, Hash, Layers, Pause, Play, Ruler, Square, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActionButtons } from "@/components/ActionButtons";
import { Badge } from "@/components/Drill";
import { CardRow } from "@/components/PlayingCard";
import { Shoe } from "@/components/Shoe";
import { type Card, buildShoe, cardValue, handInfo, hiLo, randomInt } from "@/lib/cards";
import { LEVELS, LEVEL_LABEL, type Level, deviationTitle, indexAction, signed } from "@/lib/deviations";
import { type Action, type Allowed, allowedFor, basicAction, basicAnswer } from "@/lib/strategy";
import { DEALER, type TableEvent, dealerShouldHit } from "@/lib/table";
import { SessionHistory } from "@/components/SessionHistory";
import { COUNT_MODE_LABEL, type CountMode, saveSession } from "@/lib/history";
import { useSettings } from "@/lib/persist";
import { rulesLabel } from "@/lib/rules";
import { useRules } from "@/lib/useRules";

interface RoundHand {
  cards: Card[];
  fromSplit: boolean;
  done: boolean;
  surrendered?: boolean;
}

interface RoundSeat {
  user: boolean;
  hands: RoundHand[];
  active: number;
}

interface RoundState {
  seats: RoundSeat[];
  dealer: Card[];
  holeCard: Card | null;
  holeHidden: boolean;
  phase: "play" | "dealer" | "done";
  seat: number;
}

interface DisplaySeat {
  user: boolean;
  hands: Card[][];
  active: number;
}

interface TableState {
  seats: DisplaySeat[];
  dealer: Card[];
  holeHidden: boolean;
}

interface Quiz {
  rc: number;
  decksLeft: number;
}

/** The answers are null (and not OK) for the part the mode doesn't ask. */
interface QuizResult {
  rcOk: boolean;
  decksOk: boolean;
  rc: number;
  decksAnswer: number | null;
  decksActual: number;
  rcAnswer: number | null;
}

interface ActionPrompt {
  seat: number;
  hand: number;
  allowed: Allowed;
  correct: Action;
  why?: string;
}

interface ActionFeedback {
  picked: Action;
  correct: Action;
  why?: string;
}

function isHandDone(h: RoundHand) {
  if (h.done) return true;
  if (h.fromSplit && h.cards[0]?.rank === "A" && h.cards.length >= 2) return true;
  return h.cards.length >= 2 && handInfo(h.cards).total >= 21;
}

type PlayMode = "auto" | "basic" | "deviations";

const PENETRATION = 0.75;
// speed: ms per card; askEvery: rounds between questions (0 = random 1-5)
const DEFAULTS = {
  mode: "both" as CountMode,
  play: "basic" as PlayMode,
  level: "easy" as Level,
  speed: 700,
  askEvery: 3,
  precision: 0.5 as 0.5 | 1,
  seatsN: 3,
  marks: false,
};

const MODES: { mode: CountMode; icons: LucideIcon[] }[] = [
  { mode: "both", icons: [Hash, Layers] },
  { mode: "count", icons: [Hash] },
  { mode: "decks", icons: [Layers] },
];

const PLAY_MODES: { mode: PlayMode; label: string }[] = [
  { mode: "auto", label: "Auto-deal" },
  { mode: "basic", label: "Basic strategy" },
  { mode: "deviations", label: "Deviations" },
];

function roundTo(x: number, step: number) {
  return Math.round(x / step) * step;
}

export function CountTrainer() {
  const [rules] = useRules();
  const [cfg, setCfg] = useSettings("cct-count", DEFAULTS);
  const { mode, play, level, speed, askEvery, precision, seatsN, marks } = cfg;
  const userSeat = Math.floor(seatsN / 2);
  const asksRc = mode !== "decks";
  const asksDecks = mode !== "count";
  const setMode = (v: CountMode) => setCfg({ mode: v });
  const setPlay = (v: PlayMode) => setCfg({ play: v });
  const setLevel = (v: Level) => setCfg({ level: v });
  const setSpeed = (v: number) => setCfg({ speed: v });
  const setAskEvery = (v: number) => setCfg({ askEvery: v });
  const setPrecision = (v: 0.5 | 1) => setCfg({ precision: v });
  const setSeatsN = (v: number) => setCfg({ seatsN: v });
  const setMarks = (f: (m: boolean) => boolean) => setCfg({ marks: f(marks) });
  const [showCount, setShowCount] = useState(false);

  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [table, setTable] = useState<TableState>({ seats: [], dealer: [], holeHidden: true });
  const [remaining, setRemaining] = useState(rules.decks * 52);
  const [rc, setRc] = useState(0);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [rcInput, setRcInput] = useState("");
  const [decksInput, setDecksInput] = useState<number | null>(null);
  const [stats, setStats] = useState({ asked: 0, rc: 0, decks: 0 });
  const [shuffled, setShuffled] = useState(false);
  const [actionPrompt, setActionPrompt] = useState<ActionPrompt | null>(null);
  const [actionFeedback, setActionFeedback] = useState<ActionFeedback | null>(null);

  const shoeRef = useRef<Card[]>([]);
  const posRef = useRef(0);
  const eventsRef = useRef<TableEvent[]>([]);
  const roundRef = useRef<RoundState | null>(null);
  const evIdx = useRef(0);
  const roundsSinceAsk = useRef(0);
  const nextAskAt = useRef(3);
  const rcRef = useRef(0);
  const waitingRef = useRef(false);
  // For the saved session: answers given, rounds dealt, start time, saved yet.
  const runRef = useRef<{ quizzes: QuizResult[]; rounds: number; started: number; saved: boolean } | null>(null);
  const cfgRef = useRef({ cfg, rules });
  useEffect(() => {
    cfgRef.current = { cfg, rules };
  });

  /** Saves the run to the history once, if at least one question was answered. */
  const saveRun = useCallback(() => {
    const run = runRef.current;
    if (!run || run.saved || run.quizzes.length === 0) return;
    run.saved = true;
    const { cfg: c, rules: r } = cfgRef.current;
    void saveSession(
      "count",
      {
        rules: rulesLabel(r),
        mode: c.mode,
        asked: run.quizzes.length,
        rcOk: run.quizzes.filter((q) => q.rcOk).length,
        decksOk: run.quizzes.filter((q) => q.decksOk).length,
        rounds: run.rounds,
        speedMs: c.speed,
        precision: c.precision,
        players: c.seatsN,
        seconds: Math.round((Date.now() - run.started) / 1000),
      },
      { quizzes: run.quizzes },
    );
  }, []);
  useEffect(() => saveRun, [saveRun]);

  const pickNextAsk = useCallback(() => {
    nextAskAt.current = askEvery === 0 ? 1 + randomInt(5) : askEvery;
  }, [askEvery]);

  const newShoe = useCallback(() => {
    shoeRef.current = buildShoe(rules.decks);
    posRef.current = 0;
    rcRef.current = 0;
    setRc(0);
    setRemaining(rules.decks * 52);
  }, [rules.decks]);

  const syncTable = useCallback(() => {
    const r = roundRef.current;
    if (!r) {
      setTable({ seats: [], dealer: [], holeHidden: true });
      return;
    }
    setTable({
      seats: r.seats.map((s) => ({ user: s.user, hands: s.hands.map((h) => h.cards.slice()), active: s.active })),
      dealer: r.dealer.slice(),
      holeHidden: r.holeHidden,
    });
  }, []);

  const startRound = useCallback(() => {
    setShuffled(false);
    const left = shoeRef.current.length - posRef.current;
    if (posRef.current > shoeRef.current.length * PENETRATION || left < (seatsN + 1) * 10) {
      newShoe();
      setShuffled(true);
    }
    const r: RoundState = {
      seats: Array.from({ length: seatsN }, (_, i) => ({
        user: i === Math.floor(seatsN / 2),
        hands: [{ cards: [], fromSplit: false, done: false }],
        active: 0,
      })),
      dealer: [],
      holeCard: null,
      holeHidden: true,
      phase: "play",
      seat: 0,
    };
    roundRef.current = r;
    const events: TableEvent[] = [];
    const draw = () => shoeRef.current[posRef.current++];
    for (let round = 0; round < 2; round++) {
      for (let s = 0; s < seatsN; s++) {
        events.push({ type: "deal", seat: s, hand: 0, card: draw() });
      }
      events.push({ type: "deal", seat: DEALER, card: draw(), hidden: round === 1 });
    }
    eventsRef.current = events;
    evIdx.current = 0;
    if (runRef.current) runRef.current.rounds++;
    syncTable();
  }, [newShoe, seatsN, syncTable]);

  const enterDealer = useCallback(
    (r: RoundState) => {
      r.phase = "dealer";
      const events: TableEvent[] = [{ type: "reveal" }];
      const dealerCards = r.dealer.slice();
      const dealerBJ = handInfo(dealerCards).blackjack;
      const anyLive = r.seats.some((s) =>
        s.hands.some((h) => !h.surrendered && !handInfo(h.cards).bust && !(handInfo(h.cards).blackjack && !h.fromSplit)),
      );
      if (!dealerBJ && anyLive) {
        while (dealerShouldHit(dealerCards, rules)) {
          const c = shoeRef.current[posRef.current++];
          dealerCards.push(c);
          events.push({ type: "deal", seat: DEALER, card: c });
        }
      }
      eventsRef.current = events;
      evIdx.current = 0;
    },
    [rules],
  );

  const advanceRound = useCallback(
    (r: RoundState) => {
      if (handInfo(r.dealer).blackjack) {
        r.seat = r.seats.length;
        enterDealer(r);
        return;
      }
      const up = cardValue(r.dealer[0].rank);
      const events: TableEvent[] = [];
      while (r.seat < r.seats.length) {
        const seat = r.seats[r.seat];
        if (seat.user && play !== "auto") {
          while (seat.active < seat.hands.length) {
            const hand = seat.hands[seat.active];
            if (isHandDone(hand)) {
              hand.done = true;
              seat.active++;
              continue;
            }
            if (hand.fromSplit && hand.cards.length === 1) {
              const c = shoeRef.current[posRef.current++];
              eventsRef.current = [{ type: "deal", seat: r.seat, hand: seat.active, card: c }];
              evIdx.current = 0;
              return;
            }
            const allowed = allowedFor(hand.cards, rules, { afterSplit: hand.fromSplit, splitsLeft: seat.hands.length < 4 });
            let answer: { action: Action; why?: string };
            if (play === "deviations") {
              const decksLeft = (shoeRef.current.length - posRef.current) / 52;
              const tc = decksLeft > 0 ? rcRef.current / decksLeft : 0;
              const res = indexAction(hand.cards, up, rules, tc, level, allowed);
              answer = {
                action: res.action,
                why: res.deviation ? `Index: ${deviationTitle(res.deviation)}` : "Basic strategy",
              };
            } else {
              answer = basicAnswer(hand.cards, up, rules, allowed);
            }
            waitingRef.current = true;
            setActionPrompt({
              seat: r.seat,
              hand: seat.active,
              allowed,
              correct: answer.action,
              why: answer.why,
            });
            setActionFeedback(null);
            syncTable();
            return;
          }
          r.seat++;
          continue;
        }
        const hand = seat.hands[0];
        if (!isHandDone(hand)) {
          const sim = hand.cards.slice();
          for (;;) {
            if (handInfo(sim).total >= 21) break;
            const a = basicAction(sim, up, rules, { double: sim.length === 2, split: false, surrender: false });
            if (a === "S") break;
            const c = shoeRef.current[posRef.current++];
            sim.push(c);
            events.push({ type: "deal", seat: r.seat, hand: 0, card: c });
            if (a === "D") break;
          }
          hand.done = true;
        }
        r.seat++;
        if (events.length) {
          eventsRef.current = events;
          evIdx.current = 0;
          return;
        }
      }
      enterDealer(r);
    },
    [rules, enterDealer, syncTable, play, level],
  );

  const applyAction = useCallback(
    (p: ActionPrompt, a: Action) => {
      const r = roundRef.current;
      if (!r) return;
      const seat = r.seats[p.seat];
      const hand = seat.hands[p.hand];
      const events: TableEvent[] = [];
      const draw = () => shoeRef.current[posRef.current++];
      if (a === "S") {
        hand.done = true;
      } else if (a === "R") {
        hand.surrendered = true;
        hand.done = true;
      } else if (a === "H") {
        events.push({ type: "deal", seat: p.seat, hand: p.hand, card: draw() });
      } else if (a === "D") {
        events.push({ type: "deal", seat: p.seat, hand: p.hand, card: draw() });
        hand.done = true;
      } else if (a === "P") {
        const second = hand.cards.pop()!;
        hand.fromSplit = true;
        const newHand: RoundHand = { cards: [second], fromSplit: true, done: false };
        seat.hands.splice(p.hand + 1, 0, newHand);
        events.push({ type: "deal", seat: p.seat, hand: p.hand, card: draw() });
      }
      setActionPrompt(null);
      setActionFeedback(null);
      waitingRef.current = false;
      eventsRef.current = events;
      evIdx.current = 0;
      syncTable();
    },
    [syncTable],
  );

  const onPickAction = useCallback(
    (a: Action) => {
      if (!actionPrompt || actionFeedback) return;
      if (a === actionPrompt.correct) {
        applyAction(actionPrompt, a);
      } else {
        setActionFeedback({
          picked: a,
          correct: actionPrompt.correct,
          why: actionPrompt.why,
        });
      }
    },
    [actionPrompt, actionFeedback, applyAction],
  );

  const nextAfterWrong = useCallback(() => {
    if (!actionPrompt || !actionFeedback) return;
    applyAction(actionPrompt, actionFeedback.correct);
  }, [actionPrompt, actionFeedback, applyAction]);

  // On a phone the question opens below the table, so bring it into view.
  const quizPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (quiz) quizPanel.current?.scrollIntoView({ block: "nearest" });
  }, [quiz, result]);

  const start = () => {
    newShoe();
    pickNextAsk();
    roundsSinceAsk.current = 0;
    eventsRef.current = [];
    evIdx.current = 0;
    roundRef.current = null;
    waitingRef.current = false;
    setTable({
      seats: Array.from({ length: seatsN }, (_, i) => ({ user: i === userSeat, hands: [[]], active: 0 })),
      dealer: [],
      holeHidden: true,
    });
    setStats({ asked: 0, rc: 0, decks: 0 });
    runRef.current = { quizzes: [], rounds: 0, started: Date.now(), saved: false };
    setQuiz(null);
    setResult(null);
    setActionPrompt(null);
    setActionFeedback(null);
    setPaused(false);
    setRunning(true);
  };

  // The dealing loop: one event per tick.
  const tick = useCallback(() => {
    if (waitingRef.current) return;
    if (evIdx.current < eventsRef.current.length) {
      const r = roundRef.current;
      if (!r) return;
      const ev = eventsRef.current[evIdx.current++];
      if (ev.type === "reveal") {
        if (r.holeCard) {
          rcRef.current += hiLo(r.holeCard.rank);
          setRc(rcRef.current);
        }
        r.holeHidden = false;
        syncTable();
        return;
      }
      if (ev.seat === DEALER) {
        r.dealer.push(ev.card);
      } else {
        r.seats[ev.seat].hands[ev.hand ?? 0].cards.push(ev.card);
      }
      if (ev.hidden) {
        r.holeCard = ev.card;
      } else {
        rcRef.current += hiLo(ev.card.rank);
        setRc(rcRef.current);
      }
      setRemaining((rem) => rem - 1);
      syncTable();
      return;
    }
    const r = roundRef.current;
    if (!r) {
      startRound();
      return;
    }
    if (r.phase === "play") {
      advanceRound(r);
      return;
    }
    if (r.phase === "dealer") {
      r.phase = "done";
      return;
    }
    // Round over: maybe quiz, then start the next round.
    roundsSinceAsk.current++;
    if (roundsSinceAsk.current >= nextAskAt.current) {
      roundsSinceAsk.current = 0;
      pickNextAsk();
      setQuiz({ rc: rcRef.current, decksLeft: (shoeRef.current.length - posRef.current) / 52 });
      setRcInput("");
      setDecksInput(null);
      eventsRef.current = [];
      roundRef.current = null;
      return;
    }
    startRound();
  }, [advanceRound, pickNextAsk, startRound, syncTable]);

  useEffect(() => {
    if (!running || paused || quiz || actionPrompt) return;
    const id = setInterval(tick, speed);
    return () => clearInterval(id);
  }, [running, paused, quiz, actionPrompt, tick, speed]);

  const canSubmit = (!asksRc || /\d/.test(rcInput)) && (!asksDecks || decksInput !== null);

  const submit = () => {
    if (!quiz || !canSubmit) return;
    const rcAnswer = asksRc ? Number(rcInput) : null;
    const decksAnswer = asksDecks ? decksInput : null;
    const decksActual = quiz.decksLeft;
    const rcOk = rcAnswer === quiz.rc;
    const decksOk = decksAnswer !== null && Math.abs(decksAnswer - decksActual) <= precision / 2 + 1e-9;
    const res = { rcOk, decksOk, rc: quiz.rc, rcAnswer, decksAnswer, decksActual };
    setResult(res);
    runRef.current?.quizzes.push(res);
    setStats((s) => ({ asked: s.asked + 1, rc: s.rc + (rcOk ? 1 : 0), decks: s.decks + (decksOk ? 1 : 0) }));
  };

  const cont = () => {
    setQuiz(null);
    setResult(null);
  };

  useEffect(() => {
    if (!quiz) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      if (result) cont();
      else submit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!actionFeedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        nextAfterWrong();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actionFeedback, nextAfterWrong]);

  const deckOptions: number[] = [];
  for (let x = precision; x <= rules.decks; x += precision) deckOptions.push(x);

  const chip = (on: boolean) => `chip ${on ? "bg-emerald-600" : "bg-white/10 text-white/60"}`;

  const settings = (
    <div className="panel space-y-4">
      {!running && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-28 text-sm text-white/50">Practice</span>
          {MODES.map(({ mode: m, icons }) => (
            <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={`${chip(mode === m)} inline-flex items-center gap-1.5`}>
              {icons.map((Icon, i) => (
                <Icon key={i} className="size-4" />
              ))}
              {COUNT_MODE_LABEL[m]}
            </button>
          ))}
        </div>
      )}
      {!running && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-28 text-sm text-white/50">Actions</span>
          {PLAY_MODES.map(({ mode: m, label }) => (
            <button key={m} type="button" onClick={() => setPlay(m)} aria-pressed={play === m} className={chip(play === m)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {!running && play === "deviations" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-28 text-sm text-white/50">Deviation chart</span>
          {LEVELS.map((l) => (
            <button key={l} type="button" onClick={() => setLevel(l)} aria-pressed={level === l} className={chip(level === l)}>
              {LEVEL_LABEL[l]}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-28 text-sm text-white/50">Deal speed</span>
        <input type="range" min={150} max={1500} step={50} value={1650 - speed} onChange={(e) => setSpeed(1650 - Number(e.target.value))} className="w-48 accent-emerald-500" />
        <span className="font-mono text-sm">{(speed / 1000).toFixed(2)}s / card</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-28 text-sm text-white/50">Ask every</span>
        {[1, 2, 3, 5, 8].map((n) => (
          <button key={n} type="button" onClick={() => setAskEvery(n)} className={chip(askEvery === n)}>
            {n} {n === 1 ? "round" : "rounds"}
          </button>
        ))}
        <button type="button" onClick={() => setAskEvery(0)} className={chip(askEvery === 0)}>
          Random
        </button>
      </div>
      {asksDecks && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-28 text-sm text-white/50">Decks precision</span>
          <button type="button" onClick={() => setPrecision(0.5)} className={chip(precision === 0.5)}>
            ½ deck
          </button>
          <button type="button" onClick={() => setPrecision(1)} className={chip(precision === 1)}>
            1 deck
          </button>
        </div>
      )}
      {!running && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-28 text-sm text-white/50">Players</span>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" onClick={() => setSeatsN(n)} className={chip(seatsN === n)}>
              {n}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (!running) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <h1 className="text-2xl font-bold">Count and decks remaining</h1>
        {settings}
        <button type="button" className="btn-primary" onClick={start}>
          <Play className="size-4" /> Start
        </button>
        <SessionHistory kind="count" note="Saved when you stop or leave the page, if you answered at least one question." />
      </div>
    );
  }

  const tc = remaining > 0 ? rc / (remaining / 52) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost" onClick={() => setPaused((p) => !p)} title={paused ? "Resume" : "Pause"}>
          {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            saveRun();
            setRunning(false);
          }}
          title="Stop"
        >
          <Square className="size-4" />
        </button>
        <button type="button" className={`btn-ghost ${marks ? "ring-2 ring-emerald-500" : ""}`} onClick={() => setMarks((m) => !m)} title="Deck ruler on the shoe">
          <Ruler className="size-4" />
        </button>
        <button type="button" className="btn-ghost" onClick={() => setShowCount((s) => !s)} title="Show the count (cheat)">
          {showCount ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
        {showCount && (
          <span className="rounded-lg bg-black/40 px-3 py-1.5 font-mono text-sm">
            RC {signed(rc)} · {(remaining / 52).toFixed(1)}D · TC {tc.toFixed(1)}
          </span>
        )}
        <div className="ml-auto flex items-center gap-3 font-mono text-sm">
          {asksRc && <span title="Running count right">RC {stats.rc}/{stats.asked}</span>}
          {asksDecks && <span title="Decks remaining right">Decks {stats.decks}/{stats.asked}</span>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="felt flex min-h-96 flex-col items-center justify-center gap-4 rounded-4xl p-4 sm:gap-6 sm:p-6">
            <div className="relative flex h-[112px] items-center justify-center sm:h-[157px]">
              <CardRow cards={table.dealer} hideSecond={table.holeHidden} size="lg" />
              {shuffled && <div className="absolute top-full mt-1 text-sm text-amber-300">New shoe, count starts at 0</div>}
            </div>
            <div className="flex flex-wrap items-end justify-center gap-4 sm:gap-6">
              {table.seats.map((seat, i) => (
                <div
                  key={i}
                  className={`flex min-h-[138px] min-w-20 items-end justify-center gap-2 rounded-xl p-2 sm:min-h-[183px] ${
                    seat.user ? "border border-transparent" : "border border-white/10"
                  }`}
                >
                  {seat.hands.map((cards, hi) => (
                    <div
                      key={hi}
                      className={`flex justify-center rounded-xl p-1 ${
                        seat.hands.length > 1 && hi === seat.active ? "ring-2 ring-amber-300" : ""
                      }`}
                    >
                      <CardRow cards={cards} size={seat.hands.length > 1 ? "split" : "lg"} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="flex min-h-8 items-center justify-center">
            {actionFeedback && <Badge a={actionFeedback.correct} tone="good" />}
          </div>
          <ActionButtons
            onPick={onPickAction}
            enabled={{
              H: !!actionPrompt,
              S: !!actionPrompt,
              D: !!actionPrompt?.allowed.double,
              P: !!actionPrompt?.allowed.split,
              R: !!actionPrompt?.allowed.surrender,
            }}
            correct={actionFeedback?.correct ?? null}
            picked={actionFeedback?.picked ?? null}
            disabled={!actionPrompt || !!actionFeedback}
          />
          {actionFeedback && (
            <div className="flex flex-col items-center gap-2">
              {actionFeedback.why && <div className="text-sm text-white/60">{actionFeedback.why}</div>}
              <button type="button" className="btn-primary" onClick={nextAfterWrong} title="Next (Enter)">
                <ArrowRight className="size-5" />
              </button>
            </div>
          )}
        </div>
        <div className="space-y-4">
          <div className="panel">
            <Shoe decks={rules.decks} remaining={remaining} marks={marks} className="w-full" />
          </div>
          {quiz && (
            <div ref={quizPanel} className="panel space-y-3">
              {!result ? (
                <>
                  {asksRc && (
                    <div>
                      <span className="text-sm text-white/60">Running count</span>
                      <div className="mt-1 flex gap-2">
                        {/* Phone number pads have no minus key, hence the button. */}
                        <button
                          type="button"
                          title="Switch between plus and minus"
                          // Keeps the focus, and so the phone keyboard, on the input.
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setRcInput((v) => (v.startsWith("-") ? v.slice(1) : `-${v}`))}
                          className={`flex w-14 shrink-0 items-center justify-center rounded-xl ${rcInput.startsWith("-") ? "bg-emerald-600" : "bg-white/10 hover:bg-white/20"}`}
                        >
                          <Diff className="size-6" />
                        </button>
                        <input
                          autoFocus
                          aria-label="Running count"
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          value={rcInput}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => {
                            const v = e.target.value.replace("\u2212", "-");
                            if (/^[+-]?\d*$/.test(v)) setRcInput(v.replace("+", ""));
                          }}
                          className="w-full min-w-0 rounded-xl bg-white/10 px-3 py-2 font-mono text-2xl outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  )}
                  {asksDecks && (
                    <div>
                      <span className="text-sm text-white/60">Decks remaining</span>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {deckOptions.map((d) => (
                          <button key={d} type="button" onClick={() => setDecksInput(d)} className={`w-12 rounded-lg py-1.5 font-mono text-sm ${decksInput === d ? "bg-emerald-600" : "bg-white/10"}`}>
                            {d}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <button type="button" className="btn-primary w-full" onClick={submit} disabled={!canSubmit}>
                    <Check className="size-4" />
                  </button>
                </>
              ) : (
                <>
                  {result.rcAnswer !== null && (
                    <div className={`flex flex-wrap items-center gap-2 font-mono text-lg ${result.rcOk ? "text-emerald-300" : "text-rose-300"}`}>
                      {result.rcOk ? <Check className="size-5" /> : <X className="size-5" />}
                      RC {signed(result.rc)}
                      {!result.rcOk && <span className="text-sm text-white/50">(you: {signed(result.rcAnswer)})</span>}
                    </div>
                  )}
                  {result.decksAnswer !== null && (
                    <div className={`flex flex-wrap items-center gap-2 font-mono text-lg ${result.decksOk ? "text-emerald-300" : "text-rose-300"}`}>
                      {result.decksOk ? <Check className="size-5" /> : <X className="size-5" />}
                      {result.decksActual.toFixed(2)} decks
                      {!result.decksOk && <span className="text-sm text-white/50">(you: {result.decksAnswer}, nearest {roundTo(result.decksActual, precision)})</span>}
                    </div>
                  )}
                  {asksRc && asksDecks && (
                    <div className="font-mono text-sm text-white/60">
                      TC {(result.rc / result.decksActual).toFixed(2)} → {signed(Math.floor(result.rc / result.decksActual))}
                    </div>
                  )}
                  <button type="button" className="btn-primary w-full" onClick={cont} title="Keep dealing (Enter)">
                    <Play className="size-4" />
                  </button>
                </>
              )}
            </div>
          )}
          {settings}
        </div>
      </div>
    </div>
  );
}
