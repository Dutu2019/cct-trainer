"use client";

import { Check, Diff, Eye, EyeOff, Hash, Layers, Pause, Play, Ruler, Square, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CardRow } from "@/components/PlayingCard";
import { Shoe } from "@/components/Shoe";
import { type Card, buildShoe, hiLo, randomInt } from "@/lib/cards";
import { signed } from "@/lib/deviations";
import { DEALER, type TableEvent, autoRound } from "@/lib/table";
import { SessionHistory } from "@/components/SessionHistory";
import { COUNT_MODE_LABEL, type CountMode, saveSession } from "@/lib/history";
import { useSettings } from "@/lib/persist";
import { rulesLabel } from "@/lib/rules";
import { useRules } from "@/lib/useRules";

interface TableState {
  seats: Card[][];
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

const PENETRATION = 0.75;
// speed: ms per card; askEvery: rounds between questions (0 = random 1-5)
const DEFAULTS = { mode: "both" as CountMode, speed: 700, askEvery: 3, precision: 0.5 as 0.5 | 1, seatsN: 3, marks: false };

const MODES: { mode: CountMode; icons: LucideIcon[] }[] = [
  { mode: "both", icons: [Hash, Layers] },
  { mode: "count", icons: [Hash] },
  { mode: "decks", icons: [Layers] },
];

function roundTo(x: number, step: number) {
  return Math.round(x / step) * step;
}

export function CountTrainer() {
  const [rules] = useRules();
  const [cfg, setCfg] = useSettings("cct-count", DEFAULTS);
  const { mode, speed, askEvery, precision, seatsN, marks } = cfg;
  const asksRc = mode !== "decks";
  const asksDecks = mode !== "count";
  const setMode = (v: CountMode) => setCfg({ mode: v });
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

  const shoeRef = useRef<Card[]>([]);
  const posRef = useRef(0);
  const eventsRef = useRef<TableEvent[]>([]);
  const evIdx = useRef(0);
  const roundsSinceAsk = useRef(0);
  const nextAskAt = useRef(3);
  const rcRef = useRef(0);
  const holeRef = useRef<Card | null>(null);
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
    setTable({ seats: Array.from({ length: seatsN }, () => []), dealer: [], holeHidden: true });
    setStats({ asked: 0, rc: 0, decks: 0 });
    runRef.current = { quizzes: [], rounds: 0, started: Date.now(), saved: false };
    setQuiz(null);
    setResult(null);
    setPaused(false);
    setRunning(true);
  };

  const count = (c: Card) => {
    rcRef.current += hiLo(c.rank);
    setRc(rcRef.current);
  };

  // The dealing loop: one event per tick.
  const tick = useCallback(() => {
    if (evIdx.current >= eventsRef.current.length) {
      // round over: maybe quiz, then start the next round
      if (eventsRef.current.length > 0) {
        roundsSinceAsk.current++;
        if (roundsSinceAsk.current >= nextAskAt.current) {
          roundsSinceAsk.current = 0;
          pickNextAsk();
          setQuiz({ rc: rcRef.current, decksLeft: (shoeRef.current.length - posRef.current) / 52 });
          setRcInput("");
          setDecksInput(null);
          eventsRef.current = [];
          return;
        }
      }
      setShuffled(false);
      const left = shoeRef.current.length - posRef.current;
      if (posRef.current > shoeRef.current.length * PENETRATION || left < (seatsN + 1) * 7) {
        newShoe();
        setShuffled(true);
      }
      const { events, used } = autoRound(shoeRef.current, posRef.current, seatsN, rules);
      posRef.current += used;
      if (runRef.current) runRef.current.rounds++;
      eventsRef.current = events;
      evIdx.current = 0;
      holeRef.current = null;
      setTable({ seats: Array.from({ length: seatsN }, () => []), dealer: [], holeHidden: true });
      return;
    }
    const ev = eventsRef.current[evIdx.current++];
    if (ev.type === "reveal") {
      if (holeRef.current) count(holeRef.current);
      setTable((t) => ({ ...t, holeHidden: false }));
      return;
    }
    if (ev.hidden) holeRef.current = ev.card;
    else count(ev.card);
    setRemaining((r) => r - 1);
    setTable((t) =>
      ev.seat === DEALER
        ? { ...t, dealer: [...t.dealer, ev.card] }
        : { ...t, seats: t.seats.map((s, i) => (i === ev.seat ? [...s, ev.card] : s)) },
    );
  }, [newShoe, pickNextAsk, rules, seatsN]);

  useEffect(() => {
    if (!running || paused || quiz) return;
    const id = setInterval(tick, speed);
    return () => clearInterval(id);
  }, [running, paused, quiz, tick, speed]);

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
        <div className="felt flex min-h-[420px] flex-col justify-between rounded-[2rem] p-6">
          <div className="flex flex-col items-center gap-2">
            <CardRow cards={table.dealer} hideSecond={table.holeHidden} />
            {shuffled && <div className="text-sm text-amber-300">New shoe, count starts at 0</div>}
          </div>
          <div className="flex flex-wrap items-end justify-center gap-6">
            {table.seats.map((s, i) => (
              <div key={i} className="flex min-h-28 min-w-20 items-end justify-center rounded-xl border border-white/10 p-2">
                <CardRow cards={s} />
              </div>
            ))}
          </div>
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
                    <div className={`flex items-center gap-2 font-mono text-lg ${result.rcOk ? "text-emerald-300" : "text-rose-300"}`}>
                      {result.rcOk ? <Check className="size-5" /> : <X className="size-5" />}
                      RC {signed(result.rc)}
                      {!result.rcOk && <span className="text-sm text-white/50">(you: {signed(result.rcAnswer)})</span>}
                    </div>
                  )}
                  {result.decksAnswer !== null && (
                    <div className={`flex items-center gap-2 font-mono text-lg ${result.decksOk ? "text-emerald-300" : "text-rose-300"}`}>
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
