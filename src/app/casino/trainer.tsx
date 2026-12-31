"use client";

import { ArrowRight, BadgeCheck, Coins, Eye, EyeOff, Play, RotateCcw, Ruler, ShieldCheck, ShieldX, Square, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActionButtons, ActionIcon } from "@/components/ActionButtons";
import { CardRow, PlayingCard } from "@/components/PlayingCard";
import { SessionHistory } from "@/components/SessionHistory";
import { Shoe } from "@/components/Shoe";
import { type Card, buildShoe, cardValue, handInfo, hiLo } from "@/lib/cards";
import { LEVELS, LEVEL_LABEL, type Level, deviationTitle, indexAction, signed, takeInsurance } from "@/lib/deviations";
import { TABLE_RAMP_LABELS } from "@/lib/ev";
import { saveSession } from "@/lib/history";
import { useSettings } from "@/lib/persist";
import { rulesLabel } from "@/lib/rules";
import type { Mistake } from "@/lib/sessions";
import { ACTION_NAMES, type Action, type Allowed, allowedFor, basicAction } from "@/lib/strategy";
import { dealerShouldHit } from "@/lib/table";
import { useRules } from "@/lib/useRules";

interface Hand {
  cards: Card[];
  bet: number;
  doubled?: boolean;
  surrendered?: boolean;
  fromSplit?: boolean;
  outcome?: number;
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
  activeSeat: number | null;
  dealerActive: boolean;
}
interface Stats {
  plays: number;
  playsOk: number;
  bets: number;
  betsOk: number;
  units: number;
  hands: number;
}
type Prompt =
  | { kind: "bet"; resolve: (units: number) => void }
  | { kind: "insurance"; resolve: (take: boolean) => void }
  | { kind: "play"; resolve: (a: Action) => void; allowed: Allowed };

const PENETRATION = 0.75;
const SESSION_LENGTHS = [20, 50, 100, 200, 0];
const DEFAULTS = {
  level: "medium" as Level,
  bots: 2,
  betting: true,
  ramp: [1, 1, 2, 4, 6, 8, 8],
  speed: 450,
  length: 50,
  silent: false,
  official: false,
  marks: false,
};
const NO_STATS: Stats = { plays: 0, playsOk: 0, bets: 0, betsOk: 0, units: 0, hands: 0 };

class Stopped extends Error {}

const rampBet = (ramp: number[], tc: number) => ramp[Math.max(0, Math.min(6, Math.floor(tc + 1e-9)))];
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");

export function CasinoTrainer() {
  const [rules] = useRules();
  const [s, set] = useSettings("cct-table", DEFAULTS);

  const [phase, setPhase] = useState<"setup" | "play" | "results">("setup");
  const [view, setView] = useState<View>({ dealer: [], holeHidden: true, seats: [], activeSeat: null, dealerActive: false });
  const [remaining, setRemaining] = useState(rules.decks * 52);
  const [rc, setRc] = useState(0);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats>(NO_STATS);
  const [mistakes, setMistakes] = useState<Mistake[]>([]);
  const [showCount, setShowCount] = useState(false);
  /** The session being played, kept so it can be saved once when it ends or is stopped. */
  const liveRef = useRef<{ st: Stats; errs: Mistake[]; saved: boolean } | null>(null);
  const settingsRef = useRef({ s, rules });
  useEffect(() => {
    settingsRef.current = { s, rules };
  });

  const saveLive = useCallback((complete: boolean) => {
    const live = liveRef.current;
    if (!live || live.saved || live.st.hands === 0) return;
    live.saved = true;
    const { s: cfg, rules: r } = settingsRef.current;
    const { st, errs } = live;
    void saveSession(
      "table",
      {
        rules: rulesLabel(r),
        level: cfg.level,
        hands: st.hands,
        plays: st.plays,
        playsOk: st.playsOk,
        bets: st.bets,
        betsOk: st.betsOk,
        units: st.units,
        ramp: cfg.ramp,
        betting: cfg.betting,
        silent: cfg.silent,
        official: cfg.official,
        complete,
      },
      { mistakes: errs.slice(0, 200) },
    );
  }, []);

  const stopRef = useRef(false);
  const speedRef = useRef(s.speed);
  useEffect(() => {
    speedRef.current = s.speed;
  }, [s.speed]);

  const sleep = useCallback(
    (ms: number) =>
      new Promise<void>((res, rej) => {
        setTimeout(() => (stopRef.current ? rej(new Stopped()) : res()), ms);
      }),
    [],
  );

  const run = useCallback(async () => {
    const { level, bots, betting, ramp, length, silent } = s;
    const decks = rules.decks;
    let shoe = buildShoe(decks);
    let pos = 0;
    let count = 0;
    const seatsN = bots + 1;
    const userSeat = Math.floor(seatsN / 2);
    let seats: Seat[] = [];
    let dealer: Card[] = [];
    let holeHidden = true;
    let activeSeat: number | null = null;
    let dealerActive = false;
    let handsPlayed = 0;
    const st: Stats = { ...NO_STATS };
    const errs: Mistake[] = [];
    liveRef.current = { st, errs, saved: false };

    const render = () =>
      setView({
        dealer: [...dealer],
        holeHidden,
        seats: seats.map((x) => ({ ...x, hands: x.hands.map((h) => ({ ...h, cards: [...h.cards] })) })),
        activeSeat,
        dealerActive,
      });
    const left = () => shoe.length - pos;
    const tcNow = () => count / (left() / 52);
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
    function ask(p: { kind: "bet" }): Promise<number>;
    function ask(p: { kind: "insurance" }): Promise<boolean>;
    function ask(p: { kind: "play"; allowed: Allowed }): Promise<Action>;
    function ask(p: { kind: Prompt["kind"]; allowed?: Allowed }): Promise<unknown> {
      return new Promise((resolve, reject) => {
        const check = setInterval(() => {
          if (stopRef.current) {
            clearInterval(check);
            reject(new Stopped());
          }
        }, 200);
        setPrompt({
          ...p,
          resolve: (v: unknown) => {
            clearInterval(check);
            setPrompt(null);
            resolve(v);
          },
        } as Prompt);
      });
    }
    const note = (ok: boolean, text: string) => !silent && setFlash({ ok, text });
    const sync = () => setStats({ ...st });
    const miss = (m: Mistake) => {
      errs.unshift(m);
      setMistakes([...errs]);
    };

    setRc(0);
    setRemaining(shoe.length);
    setStats(NO_STATS);
    setMistakes([]);

    while (length === 0 || handsPlayed < length) {
      if (pos > shoe.length * PENETRATION || left() < seatsN * 10 + 10) {
        shoe = buildShoe(decks);
        pos = 0;
        count = 0;
        setRc(0);
        setRemaining(shoe.length);
        setBanner("New shoe");
      } else setBanner(null);

      activeSeat = null;
      dealerActive = false;
      seats = Array.from({ length: seatsN }, (_, i) => ({ user: i === userSeat, hands: [{ cards: [], bet: 1 }], active: 0 }));
      dealer = [];
      holeHidden = true;
      setFlash(null);
      render();

      // Bet, by the true count before the deal.
      const tcStart = tcNow();
      let bet = 1;
      if (betting) {
        activeSeat = userSeat;
        render();
        bet = await ask({ kind: "bet" });
        activeSeat = null;
        const right = rampBet(ramp, tcStart);
        const ok = bet === right;
        st.bets++;
        if (ok) st.betsOk++;
        sync();
        note(ok, ok ? `Bet ${bet}` : `Bet ${right} at TC ${signed(tcStart, 1)}`);
        if (!ok) miss({ what: "bet", picked: `${bet}`, correct: `${right}`, tc: tcStart });
      }
      const user = seats[userSeat];
      const sitting = bet > 0;
      if (!sitting) user.hands = [];
      else user.hands[0].bet = bet;

      // Deal
      for (let r = 0; r < 2; r++) {
        for (const x of seats) {
          if (!x.hands.length) continue;
          x.hands[0].cards.push(draw());
          render();
          await sleep(speedRef.current);
        }
        dealer.push(draw(r === 0));
        render();
        await sleep(speedRef.current);
      }
      const up = cardValue(dealer[0].rank);
      const dealerBJ = handInfo(dealer).blackjack;
      let insured = false;

      if (up === 11 && sitting) {
        activeSeat = userSeat;
        render();
        const tc = tcNow();
        insured = await ask({ kind: "insurance" });
        const right = takeInsurance(tc, level, rules);
        const ok = insured === right;
        st.plays++;
        if (ok) st.playsOk++;
        sync();
        note(ok, ok ? (insured ? "Insured" : "No insurance") : `${right ? "Insure" : "Don't insure"} at TC ${signed(tc, 1)}`);
        if (!ok) miss({ what: "insurance", player: [...user.hands[0].cards], up: dealer[0], picked: insured ? "I" : "NI", correct: right ? "I" : "NI", tc });
      }

      if (!(up >= 10 && dealerBJ)) {
        for (let si = 0; si < seats.length; si++) {
          const seat = seats[si];
          if (!seat.user) {
            const h = seat.hands[0];
            if (handInfo(h.cards).blackjack) continue;
            activeSeat = si;
            render();
            for (;;) {
              if (handInfo(h.cards).total >= 21) break;
              const a = basicAction(h.cards, up, rules, { double: h.cards.length === 2, split: false, surrender: false });
              await sleep(speedRef.current);
              if (a === "S") break;
              h.cards.push(draw());
              render();
              if (a === "D") break;
            }
            continue;
          }
          activeSeat = si;
          for (let hi = 0; hi < seat.hands.length; hi++) {
            seat.active = hi;
            render();
            const h = seat.hands[hi];
            if (h.cards.length === 1) {
              await sleep(speedRef.current);
              h.cards.push(draw());
              render();
            }
            if (h.fromSplit && h.cards[0].rank === "A") continue;
            if (!h.fromSplit && handInfo(h.cards).blackjack) continue;
            for (;;) {
              if (handInfo(h.cards).total >= 21) break;
              const allowed = allowedFor(h.cards, rules, { afterSplit: !!h.fromSplit, splitsLeft: seat.hands.length < 4 });
              const tc = tcNow();
              const right = indexAction(h.cards, up, rules, tc, level, allowed);
              const a = await ask({ kind: "play", allowed });
              const ok = a === right.action;
              st.plays++;
              if (ok) st.playsOk++;
              sync();
              note(ok, ok ? ACTION_NAMES[a] : `${ACTION_NAMES[right.action]}${right.deviation ? `: ${deviationTitle(right.deviation)}` : ""} · TC ${signed(tc, 1)}`);
              if (!ok) miss({ what: "play", player: [...h.cards], up: dealer[0], picked: a, correct: right.action, tc });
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

      // Pause before the dealer takes over so the last action is easy to follow.
      await sleep(Math.max(450, speedRef.current));

      // Dealer
      activeSeat = null;
      dealerActive = true;
      holeHidden = false;
      see(dealer[1]);
      render();
      await sleep(speedRef.current);
      const live = seats.some((x) => x.hands.some((h) => !h.surrendered && !handInfo(h.cards).bust && !(handInfo(h.cards).blackjack && !h.fromSplit)));
      if (!dealerBJ && live) {
        while (dealerShouldHit(dealer, rules)) {
          dealer.push(draw());
          render();
          await sleep(speedRef.current);
        }
      }
      dealerActive = false;

      // Settle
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
      st.units += won;
      st.hands++;
      handsPlayed++;
      sync();
      await sleep(Math.max(1200, speedRef.current * 3));
    }
    return { st, errs };
  }, [rules, s, sleep]);

  const start = () => {
    stopRef.current = false;
    setPhase("play");
    run()
      .then(() => {
        saveLive(true);
        setPhase("results");
      })
      .catch((e) => {
        if (!(e instanceof Stopped)) throw e;
      });
  };
  const stop = () => {
    stopRef.current = true;
    saveLive(false);
    setPrompt(null);
    setPhase(stats.hands > 0 ? "results" : "setup");
  };
  useEffect(
    () => () => {
      stopRef.current = true;
      saveLive(false);
    },
    [saveLive],
  );

  const onPlay = useCallback((a: Action) => prompt?.kind === "play" && prompt.resolve(a), [prompt]);
  const chip = (on: boolean) => `chip ${on ? "bg-emerald-600" : "bg-white/10 text-white/60"}`;
  const maxBet = Math.max(1, ...s.ramp);
  const betChoices = Array.from(new Set([...(s.ramp.includes(0) ? [0] : []), ...Array.from({ length: maxBet }, (_, i) => i + 1)]));

  if (phase === "results") {
    return (
      <Results
        stats={stats}
        mistakes={mistakes}
        betting={s.betting}
        official={s.official}
        onAgain={start}
        onSetup={() => setPhase("setup")}
      />
    );
  }

  if (phase === "setup") {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <h1 className="text-2xl font-bold">All-in-one table</h1>
        <div className="panel space-y-4">
          <Row label="Index chart">
            {LEVELS.map((l) => (
              <button key={l} type="button" onClick={() => set({ level: l })} className={chip(s.level === l)}>
                {LEVEL_LABEL[l]}
              </button>
            ))}
          </Row>
          <Row label="Other players">
            {[0, 1, 2, 3, 4].map((n) => (
              <button key={n} type="button" onClick={() => set({ bots: n })} className={chip(s.bots === n)}>
                {n}
              </button>
            ))}
          </Row>
          <Row label="Hands">
            {SESSION_LENGTHS.map((n) => (
              <button key={n} type="button" onClick={() => set({ length: n })} className={chip(s.length === n)}>
                {n === 0 ? "∞" : n}
              </button>
            ))}
          </Row>
          <Row label="Bet sizing">
            <button type="button" onClick={() => set({ betting: !s.betting })} className={chip(s.betting)}>
              <Coins className="inline size-4" /> {s.betting ? "On" : "Off"}
            </button>
          </Row>
          {s.betting && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <span className="text-sm text-white/50 sm:w-28">Spread (units)</span>
              <div className="grid min-w-0 flex-1 grid-cols-7 gap-1 text-center">
                {TABLE_RAMP_LABELS.map((l, i) => (
                  <label key={l} className="block min-w-0">
                    <div className="font-mono text-[10px] text-white/50 sm:text-xs">TC {l}</div>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={s.ramp[i]}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => set({ ramp: s.ramp.map((x, j) => (j === i ? Math.max(0, Math.round(Number(e.target.value))) : x)) })}
                      className="w-full min-w-0 rounded-lg bg-white/10 px-0.5 py-1 text-center font-mono text-xs outline-none focus:ring-2 focus:ring-emerald-500 sm:text-sm"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
          <Row label="Mistakes">
            <button type="button" onClick={() => set({ silent: false })} className={chip(!s.silent)}>
              <Eye className="inline size-4" /> Show as I play
            </button>
            <button type="button" onClick={() => set({ silent: true })} className={chip(s.silent)} title="Silent mode: see mistakes only at the end">
              <VolumeX className="inline size-4" /> Silent
            </button>
          </Row>
          <Row label="Session">
            <button type="button" onClick={() => set({ official: false })} className={chip(!s.official)}>
              Practice
            </button>
            <button type="button" onClick={() => set({ official: true })} className={chip(s.official)} title="Official sessions are marked in your history">
              <BadgeCheck className="inline size-4" /> Official
            </button>
          </Row>
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-28 text-sm text-white/50">Deal speed</span>
            <input type="range" min={100} max={1000} step={50} value={1100 - s.speed} onChange={(e) => set({ speed: 1100 - Number(e.target.value) })} className="w-48 accent-emerald-500" />
          </div>
          <button type="button" className="btn-primary" onClick={start}>
            <Play className="size-4" /> Sit down
          </button>
        </div>
        <SessionHistory kind="table" note="Every session is saved, including ones you stop early (marked *). Official ones have a badge." />
      </div>
    );
  }

  const tc = remaining > 0 ? rc / (remaining / 52) : 0;
  const showMistakes = !s.silent;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost" onClick={stop} title="Leave the table">
          <Square className="size-4" />
        </button>
        <button type="button" className={`btn-ghost ${s.marks ? "ring-2 ring-emerald-500" : ""}`} onClick={() => set({ marks: !s.marks })} title="Deck ruler on the shoe">
          <Ruler className="size-4" />
        </button>
        {!s.official && (
          <button type="button" className="btn-ghost" onClick={() => setShowCount((x) => !x)} title="Show the count (practice only)">
            {showCount ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        )}
        {showCount && !s.official && (
          <span className="rounded-lg bg-black/40 px-3 py-1.5 font-mono text-sm">
            RC {signed(rc)} · {(remaining / 52).toFixed(1)}D · TC {signed(tc, 1)}
          </span>
        )}
        {s.official && (
          <span className="flex items-center gap-1 rounded-lg bg-amber-500/20 px-2 py-1 text-xs text-amber-200">
            <BadgeCheck className="size-4" /> Official
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-4 font-mono text-sm">
          <span title="Hands">
            {stats.hands}
            {s.length ? `/${s.length}` : ""}
          </span>
          {showMistakes && <span title="Correct plays">Plays {pct(stats.playsOk, stats.plays)}</span>}
          {showMistakes && s.betting && <span title="Correct bets">Bets {pct(stats.betsOk, stats.bets)}</span>}
          <span title="Units won" className={stats.units >= 0 ? "text-emerald-300" : "text-rose-300"}>
            <Coins className="inline size-4" /> {signed(stats.units, stats.units % 1 ? 1 : 0)}
          </span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-3">
          <div className="felt flex min-h-115 flex-col justify-between rounded-4xl p-6">
            <div className="flex flex-col items-center gap-2">
              <div
                className={`rounded-2xl border-2 px-4 py-2 transition-all duration-200 ${
                  view.dealerActive
                    ? "border-amber-300 bg-amber-300/10 shadow-[0_0_26px_rgba(252,211,77,0.4)]"
                    : "border-transparent"
                }`}
              >
                <CardRow cards={view.dealer} hideSecond={view.holeHidden} />
              </div>
              {banner && <div className="text-sm text-amber-300">{banner}</div>}
            </div>
            <div className="flex flex-wrap items-end justify-center gap-4">
              {view.seats.map((x, i) => {
                const split = x.hands.length > 1;
                const isActive = view.activeSeat === i && !split;
                return (
                  <div
                    key={i}
                    className={`relative flex min-h-36 min-w-28 flex-col items-center justify-end gap-1 rounded-xl border-2 p-2 transition-all duration-200 ${
                      isActive
                        ? "border-amber-300 bg-amber-300/10 shadow-[0_0_26px_rgba(252,211,77,0.4)]"
                        : x.user && !split
                          ? "border-amber-300/40 bg-black/20"
                          : "border-white/10"
                    }`}
                  >
                    <div className="flex max-w-full flex-wrap justify-center gap-3">
                      {x.hands.map((h, hi) => (
                        <div
                          key={hi}
                          className={`flex flex-col items-center gap-1 rounded-lg ${
                            view.activeSeat === i && split && hi === x.active
                              ? "ring-2 ring-amber-300 shadow-[0_0_20px_rgba(252,211,77,0.45)]"
                              : ""
                          }`}
                        >
                          <CardRow cards={h.cards} size="md" />
                          {x.user && (
                            <div className="flex items-center gap-1 font-mono text-xs">
                              <Coins className="size-3" /> {h.bet * (h.doubled ? 2 : 1)}
                              {h.outcome !== undefined && (
                                <span className={h.outcome > 0 ? "text-emerald-300" : h.outcome < 0 ? "text-rose-300" : "text-white/60"}>{signed(h.outcome, h.outcome % 1 ? 1 : 0)}</span>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex min-h-8 justify-center">
            {flash && <div className={`rounded-lg px-3 py-1 font-semibold ${flash.ok ? "text-emerald-300" : "bg-rose-600/30 text-rose-200"}`}>{flash.text}</div>}
          </div>
          <div className="flex min-h-24 justify-center">
            {prompt?.kind === "play" && (
              <ActionButtons onPick={onPlay} enabled={{ H: true, S: true, D: prompt.allowed.double, P: prompt.allowed.split, R: prompt.allowed.surrender }} />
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
              <div className="flex max-w-xl flex-wrap items-center justify-center gap-2">
                {betChoices.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => prompt.resolve(b)}
                    title={b === 0 ? "Sit out this round" : `Bet ${b} units`}
                    className={`flex size-12 items-center justify-center rounded-full border-4 border-dashed border-white/60 font-mono text-base font-bold shadow-lg ${b === 0 ? "bg-zinc-600 hover:bg-zinc-500" : "bg-rose-700 hover:bg-rose-600"}`}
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
            <Shoe decks={rules.decks} remaining={remaining} marks={s.marks} className="w-full" />
          </div>
          {showMistakes && mistakes.length > 0 && (
            <div className="panel max-h-96 space-y-1 overflow-y-auto">
              <MistakeList mistakes={mistakes} compact />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-28 text-sm text-white/50">{label}</span>
      {children}
    </div>
  );
}

function Pick({ v }: { v: string }) {
  if (v === "I") return <ShieldCheck className="size-4" />;
  if (v === "NI") return <ShieldX className="size-4" />;
  if (v === "H" || v === "S" || v === "D" || v === "P" || v === "R") return <ActionIcon action={v} />;
  return (
    <span className="flex items-center gap-1">
      <Coins className="size-4" />
      {v}
    </span>
  );
}

function MistakeList({ mistakes, compact = false }: { mistakes: Mistake[]; compact?: boolean }) {
  if (compact) {
    return (
      <>
        {mistakes.map((m, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-xs">
            {m.up && <PlayingCard card={m.up} size="sm" />}
            {m.player && <CardRow cards={m.player} size="sm" />}
            {!m.player && <span className="w-10 text-white/60">Bet</span>}
            <span className="rounded bg-rose-600/70 px-1.5 py-0.5">
              <Pick v={m.picked} />
            </span>
            <ArrowRight className="size-3 text-white/30" />
            <span className="rounded bg-emerald-600 px-1.5 py-0.5">
              <Pick v={m.correct} />
            </span>
            <span className="ml-auto font-mono text-white/40">{signed(m.tc, 1)}</span>
          </div>
        ))}
      </>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {mistakes.map((m, i) => (
        <div key={i} className="felt flex flex-col items-center gap-3 rounded-2xl p-4">
          <div className="rounded-lg bg-black/40 px-3 py-1 font-mono text-sm">TC {signed(m.tc, 1)}</div>
          {m.up && <PlayingCard card={m.up} size="md" />}
          {m.player ? <CardRow cards={m.player} size="md" /> : <div className="text-white/60">Bet size</div>}
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-rose-600/80 px-2.5 py-1">
              <Pick v={m.picked} />
            </span>
            <ArrowRight className="size-4 text-white/40" />
            <span className="rounded-lg bg-emerald-600 px-2.5 py-1">
              <Pick v={m.correct} />
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Results({
  stats,
  mistakes,
  betting,
  official,
  onAgain,
  onSetup,
}: {
  stats: Stats;
  mistakes: Mistake[];
  betting: boolean;
  official: boolean;
  onAgain: () => void;
  onSetup: () => void;
}) {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="panel space-y-4 py-6">
        <div className="flex flex-wrap items-center justify-center gap-8 text-center">
          <Big label="Hands" value={String(stats.hands)} />
          <Big label="Plays right" value={pct(stats.playsOk, stats.plays)} tone={stats.plays && stats.playsOk / stats.plays >= 0.9 ? "good" : "bad"} />
          {betting && <Big label="Bets right" value={pct(stats.betsOk, stats.bets)} tone={stats.bets && stats.betsOk / stats.bets >= 0.9 ? "good" : "bad"} />}
          <Big label="Units" value={signed(stats.units, stats.units % 1 ? 1 : 0)} tone={stats.units >= 0 ? "good" : "bad"} />
        </div>
        <div className="flex items-center justify-center gap-1 text-sm text-white/50">
          {official && <BadgeCheck className="size-4 text-amber-200" />} Saved to your session history
        </div>
        <div className="flex justify-center gap-2">
          <button type="button" className="btn-primary" onClick={onAgain}>
            <RotateCcw className="size-4" /> Again
          </button>
          <button type="button" className="btn-ghost" onClick={onSetup}>
            Settings
          </button>
        </div>
      </div>
      {mistakes.length > 0 && <MistakeList mistakes={mistakes} />}
    </div>
  );
}

function Big({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div>
      <div className={`font-mono text-4xl font-bold ${tone === "good" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : ""}`}>{value}</div>
      <div className="text-xs text-white/50">{label}</div>
    </div>
  );
}
