"use client";

import { Check, Coins, Eye, EyeOff, Play, Ruler, ShieldCheck, ShieldX, Square, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActionButtons, ActionIcon } from "@/components/ActionButtons";
import { CardRow } from "@/components/PlayingCard";
import { Shoe } from "@/components/Shoe";
import { type Card, buildShoe, cardValue, handInfo, handLabel, hiLo, upLabel } from "@/lib/cards";
import { LEVELS, type Level, deviationTitle, indexAction, indexLabel, takeInsurance } from "@/lib/deviations";
import { ACTION_NAMES, type Action, allowedFor, basicAction } from "@/lib/strategy";
import { dealerShouldHit } from "@/lib/table";
import { useRules } from "@/lib/useRules";

interface Hand {
  cards: Card[];
  bet: number;
  doubled?: boolean;
  surrendered?: boolean;
  fromSplit?: boolean;
  done?: boolean;
  outcome?: number; // units won/lost
}
interface Seat {
  user: boolean;
  hands: Hand[];
  active: number;
}
interface View {
  dealer: Card[];
  holeHidden: boolean;
  seats: Seat[];
}
interface Mistake {
  what: string;
  picked: string;
  correct: string;
  tc: number;
}
interface Stats {
  plays: number;
  playsOk: number;
  bets: number;
  betsOk: number;
  units: number;
  rounds: number;
}

type Prompt =
  | { kind: "bet"; resolve: (units: number) => void }
  | { kind: "insurance"; resolve: (take: boolean) => void }
  | { kind: "play"; resolve: (a: Action) => void; allowed: ReturnType<typeof allowedFor> };

const PENETRATION = 0.75;

class Stopped extends Error {}

/** Bet ramp in units for a floored true count. */
function rampBet(tc: number, maxUnits: number) {
  if (tc <= 1) return 1;
  return Math.min(maxUnits, 2 * (tc - 1));
}

const BET_OPTIONS = [1, 2, 4, 6, 8, 10, 12];

export function CasinoTrainer() {
  const [rules] = useRules();
  const [level, setLevel] = useState<Level>("medium");
  const [bots, setBots] = useState(2);
  const [betting, setBetting] = useState(true);
  const [maxUnits, setMaxUnits] = useState(8);
  const [speed, setSpeed] = useState(450);

  const [running, setRunning] = useState(false);
  const [view, setView] = useState<View>({ dealer: [], holeHidden: true, seats: [] });
  const [remaining, setRemaining] = useState(rules.decks * 52);
  const [rc, setRc] = useState(0);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats>({ plays: 0, playsOk: 0, bets: 0, betsOk: 0, units: 0, rounds: 0 });
  const [mistakes, setMistakes] = useState<Mistake[]>([]);
  const [marks, setMarks] = useState(false);
  const [showCount, setShowCount] = useState(false);

  const stopRef = useRef(false);
  const speedRef = useRef(speed);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  const sleep = useCallback(
    (ms: number) =>
      new Promise<void>((res, rej) => {
        setTimeout(() => (stopRef.current ? rej(new Stopped()) : res()), ms);
      }),
    [],
  );

  const run = useCallback(async () => {
    const decks = rules.decks;
    let shoe = buildShoe(decks);
    let pos = 0;
    let count = 0;
    const seatsN = bots + 1;
    const userSeat = Math.floor(seatsN / 2);
    let seats: Seat[] = [];
    let dealer: Card[] = [];
    let holeHidden = true;

    const render = () => setView({ dealer: [...dealer], holeHidden, seats: seats.map((s) => ({ ...s, hands: s.hands.map((h) => ({ ...h, cards: [...h.cards] })) })) });
    const left = () => shoe.length - pos;
    const tcNow = () => Math.floor(count / (left() / 52) + 1e-9);
    const see = (c: Card) => {
      count += hiLo(c.rank);
      setRc(count);
    };
    const draw = (visible = true) => {
      const c = shoe[pos++];
      setRemaining(shoe.length - pos);
      if (visible) see(c);
      return c;
    };
    const ask = <T,>(p: Omit<Extract<Prompt, { kind: string }>, "resolve"> & { kind: Prompt["kind"] }) =>
      new Promise<T>((resolve, reject) => {
        const check = setInterval(() => {
          if (stopRef.current) {
            clearInterval(check);
            reject(new Stopped());
          }
        }, 200);
        setPrompt({
          ...p,
          resolve: (v: T) => {
            clearInterval(check);
            setPrompt(null);
            resolve(v);
          },
        } as unknown as Prompt);
      });
    const note = (ok: boolean, text: string) => setFlash({ ok, text });
    const miss = (m: Mistake) => setMistakes((ms) => [m, ...ms].slice(0, 100));

    setRc(0);
    setRemaining(shoe.length);

    for (;;) {
      if (pos > shoe.length * PENETRATION || left() < seatsN * 10 + 10) {
        shoe = buildShoe(decks);
        pos = 0;
        count = 0;
        setRc(0);
        setRemaining(shoe.length);
        setBanner("Shuffle: new shoe, count back to 0");
      } else setBanner(null);

      seats = Array.from({ length: seatsN }, (_, i) => ({ user: i === userSeat, hands: [{ cards: [], bet: 1 }], active: 0 }));
      dealer = [];
      holeHidden = true;
      setFlash(null);
      render();

      // Bet
      const tcStart = tcNow();
      let bet = 1;
      if (betting) {
        bet = await ask<number>({ kind: "bet" });
        const right = rampBet(tcStart, maxUnits);
        const ok = bet === right;
        setStats((s) => ({ ...s, bets: s.bets + 1, betsOk: s.betsOk + (ok ? 1 : 0) }));
        note(ok, ok ? `Bet ${bet}` : `Bet ${right} at TC ${indexLabel(tcStart)}`);
        if (!ok) miss({ what: "Bet", picked: `${bet}u`, correct: `${right}u`, tc: tcStart });
        seats[userSeat].hands[0].bet = bet;
      }

      // Deal
      for (let r = 0; r < 2; r++) {
        for (const s of seats) {
          s.hands[0].cards.push(draw());
          render();
          await sleep(speedRef.current);
        }
        dealer.push(draw(r === 0));
        render();
        await sleep(speedRef.current);
      }
      const up = cardValue(dealer[0].rank);
      const dealerBJ = handInfo(dealer).blackjack;
      const user = seats[userSeat];
      let insured = false;

      if (up === 11) {
        const tc = tcNow();
        insured = await ask<boolean>({ kind: "insurance" });
        const right = takeInsurance(tc, level, rules);
        const ok = insured === right;
        setStats((s) => ({ ...s, plays: s.plays + 1, playsOk: s.playsOk + (ok ? 1 : 0) }));
        note(ok, ok ? "Insurance" : right ? `Insure at TC ${indexLabel(tc)}` : `No insurance at TC ${indexLabel(tc)}`);
        if (!ok) miss({ what: "Insurance", picked: insured ? "Insure" : "No", correct: right ? "Insure" : "No", tc });
      }

      if (!(up >= 10 && dealerBJ)) {
        for (let si = 0; si < seats.length; si++) {
          const seat = seats[si];
          if (!seat.user) {
            const h = seat.hands[0];
            if (handInfo(h.cards).blackjack) continue;
            seat.active = 0;
            for (;;) {
              if (handInfo(h.cards).total >= 21) break;
              const a = basicAction(h.cards, up, rules, { double: h.cards.length === 2, split: false, surrender: false });
              if (a === "S") break;
              await sleep(speedRef.current);
              h.cards.push(draw());
              render();
              if (a === "D") break;
            }
            continue;
          }
          // The user's seat
          for (let hi = 0; hi < seat.hands.length; hi++) {
            seat.active = hi;
            render();
            const h = seat.hands[hi];
            if (h.cards.length === 1) {
              await sleep(speedRef.current);
              h.cards.push(draw());
              render();
            }
            const splitAces = h.fromSplit && h.cards[0].rank === "A";
            if (splitAces) continue;
            if (!h.fromSplit && handInfo(h.cards).blackjack) continue;
            for (;;) {
              if (handInfo(h.cards).total >= 21) break;
              const allowed = allowedFor(h.cards, rules, { afterSplit: !!h.fromSplit, splitsLeft: seat.hands.length < 4 });
              const tc = tcNow();
              const right = indexAction(h.cards, up, rules, tc, level, allowed);
              const a = await ask<Action>({ kind: "play", allowed } as never);
              const ok = a === right.action;
              setStats((s) => ({ ...s, plays: s.plays + 1, playsOk: s.playsOk + (ok ? 1 : 0) }));
              const label = `${handLabel(h.cards)} v ${upLabel(up)}`;
              note(
                ok,
                ok
                  ? ACTION_NAMES[a]
                  : `${label}: ${ACTION_NAMES[right.action]}${right.deviation ? ` (index ${deviationTitle(right.deviation)} at ${indexLabel(right.deviation.index)})` : ""}, TC ${indexLabel(tc)}`,
              );
              if (!ok) miss({ what: label, picked: a, correct: right.action, tc });
              if (a === "S") break;
              if (a === "R") {
                h.surrendered = true;
                break;
              }
              if (a === "P") {
                const second: Hand = { cards: [h.cards.pop()!], bet: h.bet, fromSplit: true };
                h.fromSplit = true;
                seat.hands.splice(hi + 1, 0, second);
                await sleep(speedRef.current);
                h.cards.push(draw());
                render();
                if (h.cards[0].rank === "A") break;
                continue;
              }
              await sleep(speedRef.current / 2);
              h.cards.push(draw());
              render();
              if (a === "D") {
                h.doubled = true;
                break;
              }
            }
          }
        }
      }

      // Dealer
      holeHidden = false;
      see(dealer[1]);
      render();
      await sleep(speedRef.current);
      const live = seats.some((s) => s.hands.some((h) => !h.surrendered && !handInfo(h.cards).bust && !(handInfo(h.cards).blackjack && !h.fromSplit)));
      if (!dealerBJ && live) {
        while (dealerShouldHit(dealer, rules)) {
          dealer.push(draw());
          render();
          await sleep(speedRef.current);
        }
      }

      // Settle the user's hands
      const d = handInfo(dealer);
      let won = 0;
      for (const h of user.hands) {
        const info = handInfo(h.cards);
        const stake = h.bet * (h.doubled ? 2 : 1);
        let o: number;
        if (h.surrendered) o = -h.bet / 2;
        else if (d.blackjack) o = info.blackjack && !h.fromSplit ? 0 : -h.bet;
        else if (info.blackjack && !h.fromSplit) o = 1.5 * h.bet;
        else if (info.bust) o = -stake;
        else if (d.bust || info.total > d.total) o = stake;
        else if (info.total < d.total) o = -stake;
        else o = 0;
        h.outcome = o;
        won += o;
      }
      if (insured) won += d.blackjack ? bet : -bet / 2;
      render();
      setStats((s) => ({ ...s, units: s.units + won, rounds: s.rounds + 1 }));
      await sleep(Math.max(1200, speedRef.current * 3));
    }
  }, [rules, bots, betting, maxUnits, level, sleep]);

  const start = () => {
    stopRef.current = false;
    setStats({ plays: 0, playsOk: 0, bets: 0, betsOk: 0, units: 0, rounds: 0 });
    setMistakes([]);
    setRunning(true);
    run().catch((e) => {
      if (!(e instanceof Stopped)) throw e;
    });
  };
  const stop = () => {
    stopRef.current = true;
    setPrompt(null);
    setRunning(false);
  };
  useEffect(() => () => {
    stopRef.current = true;
  }, []);

  const onPlay = useCallback((a: Action) => prompt?.kind === "play" && prompt.resolve(a), [prompt]);
  const chip = (on: boolean) => `chip ${on ? "bg-emerald-600" : "bg-white/10 text-white/60"}`;

  if (!running) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <h1 className="text-2xl font-bold">All-in-one table</h1>
        <div className="panel space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-sm text-white/50">Index chart</span>
            {LEVELS.map((l) => (
              <button key={l} type="button" onClick={() => setLevel(l)} className={chip(level === l)}>
                {l[0].toUpperCase() + l.slice(1)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-sm text-white/50">Other players</span>
            {[0, 1, 2, 3, 4].map((n) => (
              <button key={n} type="button" onClick={() => setBots(n)} className={chip(bots === n)}>
                {n}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-sm text-white/50">Bet sizing</span>
            <button type="button" onClick={() => setBetting(!betting)} className={chip(betting)}>
              <Coins className="inline size-4" /> {betting ? "On" : "Off"}
            </button>
            {betting &&
              [8, 12].map((n) => (
                <button key={n} type="button" onClick={() => setMaxUnits(n)} className={chip(maxUnits === n)}>
                  1-{n}
                </button>
              ))}
          </div>
          {betting && (
            <p className="text-xs text-white/50">
              Ramp: TC +1 or less bet 1 unit, then 2 units per true count above +1 (TC +2 = 2, +3 = 4, +4 = 6 ...), up to {maxUnits}.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-28 text-sm text-white/50">Deal speed</span>
            <input type="range" min={100} max={1000} step={50} value={1100 - speed} onChange={(e) => setSpeed(1100 - Number(e.target.value))} className="w-48 accent-emerald-500" />
          </div>
          <button type="button" className="btn-primary" onClick={start}>
            <Play className="size-4" /> Sit down
          </button>
        </div>
      </div>
    );
  }

  const tc = remaining > 0 ? rc / (remaining / 52) : 0;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost" onClick={stop} title="Leave the table">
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
            RC {indexLabel(rc)} · {(remaining / 52).toFixed(1)}D · TC {tc.toFixed(1)}
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-4 font-mono text-sm">
          <span title="Correct plays">Plays {pct(stats.playsOk, stats.plays)}</span>
          {betting && <span title="Correct bets">Bets {pct(stats.betsOk, stats.bets)}</span>}
          <span title="Units won" className={stats.units >= 0 ? "text-emerald-300" : "text-rose-300"}>
            <Coins className="inline size-4" /> {stats.units > 0 ? "+" : ""}
            {stats.units}
          </span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-3">
          <div className="felt flex min-h-[440px] flex-col justify-between rounded-[2rem] p-6">
            <div className="flex flex-col items-center gap-2">
              <CardRow cards={view.dealer} hideSecond={view.holeHidden} />
              {banner && <div className="text-sm text-amber-300">{banner}</div>}
            </div>
            <div className="flex flex-wrap items-end justify-center gap-4">
              {view.seats.map((s, i) => (
                <div key={i} className={`flex min-h-32 min-w-24 flex-col items-center justify-end gap-1 rounded-xl p-2 ${s.user ? "border-2 border-amber-300/70 bg-black/20" : "border border-white/10"}`}>
                  <div className="flex gap-3">
                    {s.hands.map((h, hi) => (
                      <div key={hi} className={`flex flex-col items-center gap-1 ${s.user && s.hands.length > 1 && hi === s.active ? "rounded-lg ring-2 ring-amber-300" : ""}`}>
                        <CardRow cards={h.cards} size={s.user ? "md" : "sm"} />
                        {s.user && (
                          <div className="flex items-center gap-1 font-mono text-xs">
                            <Coins className="size-3" /> {h.bet * (h.doubled ? 2 : 1)}
                            {h.outcome !== undefined && (
                              <span className={h.outcome > 0 ? "text-emerald-300" : h.outcome < 0 ? "text-rose-300" : "text-white/60"}>
                                {h.outcome > 0 ? "+" : ""}
                                {h.outcome}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="flex min-h-8 justify-center">
            {flash && (
              <div className={`flex items-center gap-2 font-semibold ${flash.ok ? "text-emerald-300" : "text-rose-300"}`}>
                {flash.ok ? <Check className="size-5" /> : <X className="size-5" />}
                {flash.text}
              </div>
            )}
          </div>
          <div className="flex min-h-24 justify-center">
            {prompt?.kind === "play" && (
              <ActionButtons
                onPick={onPlay}
                enabled={{ H: true, S: true, D: prompt.allowed.double, P: prompt.allowed.split, R: prompt.allowed.surrender }}
              />
            )}
            {prompt?.kind === "insurance" && (
              <div className="flex gap-3">
                <button type="button" title="Take insurance" onClick={() => prompt.resolve(true)} className="flex size-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-white/15 bg-white/10 hover:bg-white/20">
                  <ShieldCheck className="size-8" />
                  <span className="text-[10px] uppercase opacity-70">Insure</span>
                </button>
                <button type="button" title="No insurance" onClick={() => prompt.resolve(false)} className="flex size-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-white/15 bg-white/10 hover:bg-white/20">
                  <ShieldX className="size-8" />
                  <span className="text-[10px] uppercase opacity-70">No</span>
                </button>
              </div>
            )}
            {prompt?.kind === "bet" && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {BET_OPTIONS.filter((b) => b <= maxUnits).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => prompt.resolve(b)}
                    title={`Bet ${b} units`}
                    className="flex size-14 items-center justify-center rounded-full border-4 border-dashed border-white/60 bg-rose-700 font-mono text-lg font-bold shadow-lg hover:bg-rose-600"
                  >
                    {b}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="space-y-4">
          <div className="panel">
            <Shoe decks={rules.decks} remaining={remaining} marks={marks} className="w-full" />
          </div>
          {mistakes.length > 0 && (
            <div className="panel max-h-96 space-y-1 overflow-y-auto text-sm">
              <h2 className="mb-2 font-semibold">Mistakes</h2>
              {mistakes.map((m, i) => (
                <div key={i} className="flex items-center gap-2 font-mono text-xs">
                  <span className="w-28 truncate text-white/70">{m.what}</span>
                  <span className="text-rose-300">{isAction(m.picked) ? <ActionIcon action={m.picked} /> : m.picked}</span>
                  <span className="text-white/30">→</span>
                  <span className="text-emerald-300">{isAction(m.correct) ? <ActionIcon action={m.correct} /> : m.correct}</span>
                  <span className="ml-auto text-white/40">TC {indexLabel(m.tc)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function isAction(x: string): x is Action {
  return x === "H" || x === "S" || x === "D" || x === "P" || x === "R";
}
