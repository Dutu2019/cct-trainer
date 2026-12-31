"use client";

import { Calculator, Loader2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  type Betting,
  type EvResult,
  type Game,
  MAX_SPREAD_HANDS,
  RAMP_LABELS,
  normalizeHands,
  normalizeRamp,
  normalizeSitOutAt,
  simulate,
} from "@/lib/ev";
import { useSettings } from "@/lib/persist";

const GAME: Game = {
  decks: 6,
  penetration: 0.75,
  h17: false,
  das: true,
  surrender: true,
  resplitAces: false,
  maxHands: 4,
  payout: 1.5,
  players: 2,
};
const BET: Betting = {
  unit: 25,
  ramp: [1, 1, 1, 1, 1, 1, 2, 4, 6, 8, 8],
  hands: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  sitOutAt: null,
  bankroll: 10000,
  roundsPerHour: 100,
};
const PRESETS: [string, number[]][] = [
  ["1-5", [1, 1, 1, 1, 1, 1, 2, 3, 4, 5, 5]],
  ["1-8", [1, 1, 1, 1, 1, 1, 2, 4, 6, 8, 8]],
  ["1-10", [1, 1, 1, 1, 1, 1, 2, 4, 6, 8, 10]],
  ["1-12", [1, 1, 1, 1, 1, 2, 4, 6, 8, 10, 12]],
  ["1-15", [1, 1, 1, 1, 1, 2, 4, 8, 10, 12, 15]],
];

const money = (x: number) =>
  `${x < 0 ? "-" : ""}$${Math.abs(x).toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: Math.abs(x) < 100 ? 2 : 0 })}`;
const pct = (x: number, d = 2) => `${(x * 100).toFixed(d)}%`;
const pctShort = (x: number) => (x > 0 && x < 0.01 ? "<1%" : `${Math.round(x * 100)}%`);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
      <span className="text-white/60">{label}</span>
      {children}
    </label>
  );
}

function Num({
  value,
  onChange,
  step = 1,
  min = 0,
  className = "w-24",
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  className?: string;
}) {
  return (
    <input
      type="number"
      value={value}
      step={step}
      min={min}
      onChange={(e) => onChange(Number(e.target.value))}
      onFocus={(e) => e.currentTarget.select()}
      className={`${className} rounded-lg bg-white/10 px-2 py-1 text-right font-mono outline-none focus:ring-2 focus:ring-emerald-500`}
    />
  );
}

function Seg<T extends string | number | boolean>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {options.map(([v, l]) => (
        <button
          key={String(v)}
          type="button"
          onClick={() => onChange(v)}
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${value === v ? "bg-emerald-600" : "bg-white/10 text-white/60"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
}) {
  return (
    <div className="min-w-0 rounded-xl bg-white/5 p-3">
      <div className="text-xs text-white/50">{label}</div>
      <div
        className={`wrap-break-word font-mono text-lg font-bold sm:text-xl ${tone === "good" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : ""}`}
      >
        {value}
      </div>
    </div>
  );
}

export function EvCalculator() {
  const [game, g] = useSettings("cct-ev-game", GAME);
  const [bet, b] = useSettings("cct-ev-bet", BET);
  const [result, setResult] = useState<EvResult | null>(null);
  const [busy, setBusy] = useState(false);
  const ramp = normalizeRamp(bet.ramp);
  const spreadHands = normalizeHands(bet.hands).map((x) =>
    Math.max(0, Math.min(MAX_SPREAD_HANDS, Math.round(x))),
  );
  const sitOutAt = normalizeSitOutAt(bet.sitOutAt);
  const ghostAt = (tc: number) => sitOutAt !== null && tc <= sitOutAt;

  const run = () => {
    setBusy(true);
    setTimeout(() => {
      setResult(simulate(game, bet, Math.round(18000 / game.decks)));
      setBusy(false);
    }, 20);
  };

  const maxFreq = result ? Math.max(...result.buckets.map((k) => k.freq)) : 1;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-2xl font-bold">EV and risk of ruin</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="panel space-y-2.5">
          <h2 className="font-semibold">Game</h2>
          <Field label="Decks">
            <Seg
              value={game.decks}
              options={[1, 2, 4, 6, 8].map((n) => [n, String(n)])}
              onChange={(v) => g({ decks: v })}
            />
          </Field>
          <Field label={`Penetration ${Math.round(game.penetration * 100)}%`}>
            <input
              type="range"
              min={0.5}
              max={0.9}
              step={0.05}
              value={game.penetration}
              onChange={(e) => g({ penetration: Number(e.target.value) })}
              className="w-40 accent-emerald-500"
            />
          </Field>
          <Field label="Dealer soft 17">
            <Seg
              value={game.h17}
              options={[
                [false, "Stands"],
                [true, "Hits"],
              ]}
              onChange={(v) => g({ h17: v })}
            />
          </Field>
          <Field label="Blackjack pays">
            <Seg
              value={game.payout}
              options={[
                [1.5, "3:2"],
                [1.2, "6:5"],
              ]}
              onChange={(v) => g({ payout: v })}
            />
          </Field>
          <Field label="Double after split">
            <Seg
              value={game.das}
              options={[
                [true, "Yes"],
                [false, "No"],
              ]}
              onChange={(v) => g({ das: v })}
            />
          </Field>
          <Field label="Late surrender">
            <Seg
              value={game.surrender}
              options={[
                [true, "Yes"],
                [false, "No"],
              ]}
              onChange={(v) => g({ surrender: v })}
            />
          </Field>
          <Field label="Resplit aces">
            <Seg
              value={game.resplitAces}
              options={[
                [true, "Yes"],
                [false, "No"],
              ]}
              onChange={(v) => g({ resplitAces: v })}
            />
          </Field>
          <Field label="Split up to">
            <Seg
              value={game.maxHands}
              options={[
                [2, "2"],
                [3, "3"],
                [4, "4"],
              ]}
              onChange={(v) => g({ maxHands: v })}
            />
          </Field>
          <Field label="Other players">
            <Seg
              value={game.players}
              options={[0, 1, 2, 3, 4, 5, 6].map((n) => [n, String(n)])}
              onChange={(v) => g({ players: v })}
            />
          </Field>
        </div>
        <div className="panel space-y-2.5">
          <h2 className="font-semibold">Money</h2>
          <Field label="Table min (1 unit, $)">
            <Num value={bet.unit} onChange={(v) => b({ unit: v })} step={5} />
          </Field>
          <Field label="Bankroll ($)">
            <Num
              value={bet.bankroll}
              onChange={(v) => b({ bankroll: v })}
              step={1000}
              className="w-28"
            />
          </Field>
          <Field label="Rounds per hour">
            <Num
              value={bet.roundsPerHour}
              onChange={(v) => b({ roundsPerHour: v })}
              step={10}
            />
          </Field>
          <div className="space-y-2 pt-2">
            <div className="flex flex-wrap items-center gap-1 text-sm text-white/60">
              <span className="mr-auto">Bet spread</span>
              {PRESETS.map(([name, presetRamp]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => b({ ramp: presetRamp })}
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold ${ramp.join() === presetRamp.join() ? "bg-emerald-600 text-white" : "bg-white/10"}`}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-[1.5rem_repeat(11,minmax(0,1fr))] items-center gap-x-0.5 gap-y-1 text-center sm:grid-cols-[2rem_repeat(11,minmax(0,1fr))] sm:gap-1">
              <div />
              {RAMP_LABELS.map((l, i) => {
                const tc = i - 4;
                if (tc >= 0) return <div key={`sit-${l}`} />;
                const selected = sitOutAt === tc;
                const ghost = ghostAt(tc);
                return (
                  <button
                    key={`sit-${l}`}
                    type="button"
                    title={`Sit out at true count ${l} and below with ghost hands (no bet)`}
                    aria-label={`Sit out at true count ${l} and below with ghost hands`}
                    aria-pressed={selected}
                    onClick={() => b({ sitOutAt: selected ? null : tc })}
                    className={`min-w-0 rounded px-0 py-0.5 text-[8px] font-semibold leading-none sm:text-[10px] ${
                      selected
                        ? "bg-rose-600 text-white"
                        : ghost
                          ? "bg-rose-600/25 text-rose-200 hover:bg-rose-600/40"
                          : "bg-white/10 text-white/40 hover:bg-white/20 hover:text-white"
                    }`}
                  >
                    Sit
                  </button>
                );
              })}
              <div />
              {RAMP_LABELS.map((l) => (
                <div key={l} className="truncate font-mono text-[8px] text-white/50 sm:text-xs">
                  {l}
                </div>
              ))}
              <div className="text-left text-[9px] uppercase tracking-wide text-white/40 sm:text-[10px]">
                Units
              </div>
              {RAMP_LABELS.map((l, i) => {
                const ghost = ghostAt(i - 4);
                return (
                  <input
                    key={l}
                    type="number"
                    min={0}
                    value={ghost ? 0 : ramp[i]}
                    disabled={ghost}
                    title={
                      ghost
                        ? `Ghost hand at true count ${l} (no bet)`
                        : `Units per hand at true count ${l} (0 = sit out)`
                    }
                    aria-label={`Units per hand at true count ${l}`}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                      b({
                        ramp: ramp.map((x, j) =>
                          j === i ? Number(e.target.value) : x,
                        ),
                      })
                    }
                    className="w-full min-w-0 appearance-none rounded-lg bg-white/10 px-0 py-1 text-center font-mono text-[10px] outline-none focus:ring-2 focus:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-35 sm:px-0.5 sm:text-sm"
                  />
                );
              })}
              <div className="text-left text-[9px] uppercase tracking-wide text-white/40 sm:text-[10px]">
                Hands
              </div>
              {RAMP_LABELS.map((l, i) => {
                const ghost = ghostAt(i - 4);
                return (
                  <input
                    key={l}
                    type="number"
                    min={0}
                    max={MAX_SPREAD_HANDS}
                    value={ghost ? 0 : spreadHands[i]}
                    disabled={ghost}
                    title={
                      ghost
                        ? `Ghost hand at true count ${l} (no bet)`
                        : `Hands played at true count ${l} (0 = sit out)`
                    }
                    aria-label={`Hands played at true count ${l}`}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                      b({
                        hands: spreadHands.map((x, j) =>
                          j === i ? Number(e.target.value) : x,
                        ),
                      })
                    }
                    className="w-full min-w-0 appearance-none rounded-lg bg-white/10 px-0 py-1 text-center font-mono text-[10px] outline-none focus:ring-2 focus:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-35 sm:px-0.5 sm:text-sm"
                  />
                );
              })}
            </div>
            <p className="text-[11px] text-white/40">
              Units are per hand; 0 units or 0 hands sits out. Click Sit above a
              negative count to sit out at that count and below: those rounds
              become ghost hands (no bet) and keep the shoe moving as if you
              left the shoe. Example: 1 hand of $15 up to 2 hands of $300 with a
              $15 unit and 20 units at +6.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary mt-3 w-full"
            onClick={run}
            disabled={busy}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Calculator className="size-4" />
            )}{" "}
            Calculate
          </button>
        </div>
      </div>

      {result && (
        <div className="panel space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat
              label="EV per hour"
              value={money(result.evPerHour)}
              tone={result.evPerHour > 0 ? "good" : "bad"}
            />
            <Stat label="SD per hour" value={money(result.sdPerHour)} />
            <Stat
              label="Risk of ruin"
              value={pct(result.ror, 1)}
              tone={
                result.ror < 0.05
                  ? "good"
                  : result.ror > 0.2
                    ? "bad"
                    : undefined
              }
            />
            <Stat
              label="Your edge"
              value={pct(result.advantage)}
              tone={result.advantage > 0 ? "good" : "bad"}
            />
            <Stat label="Off the top edge" value={pct(result.base)} />
            <Stat label="Avg bet / round" value={money(result.avgBet)} />
            <Stat label="EV per round" value={money(result.evPerRound)} />
            <Stat
              label="N0 (hours)"
              value={
                Number.isFinite(result.n0)
                  ? Math.round(result.n0).toLocaleString()
                  : "∞"
              }
            />
          </div>
          <div>
            <div className="mb-2 text-sm text-white/60">
              How often each true count comes up, with your edge and bet there
            </div>
            <div className="flex h-48 items-end gap-0 sm:gap-1">
              {result.buckets.map((k) => {
                const label = RAMP_LABELS[k.tc + 4];
                return (
                  <div
                    key={k.tc}
                    className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1"
                    title={`TC ${label}: ${pct(k.freq, 1)} of rounds, edge ${pct(k.edge)}, ${
                      k.ghost
                        ? "ghost hand (no bet)"
                        : k.hands > 0
                          ? `bet ${k.hands} × ${money(k.units * bet.unit)} per hand (${money(k.hands * k.units * bet.unit)} total)`
                          : "sit out"
                    }`}
                  >
                    <div className="font-mono text-[8px] text-white/50 sm:text-[10px]">
                      <span className="hidden sm:inline">{pct(k.freq, 1)}</span>
                      <span className="sm:hidden">{pctShort(k.freq)}</span>
                    </div>
                    <div
                      className={`w-full rounded-t ${k.edge > 0 ? "bg-emerald-500" : "bg-rose-500/70"}`}
                      style={{ height: `${(k.freq / maxFreq) * 120}px` }}
                    />
                    <div className="font-mono text-[8px] sm:text-xs">{label}</div>
                    <div className="max-w-full truncate font-mono text-[8px] text-amber-300 sm:text-[10px]">
                      {k.ghost
                        ? "ghost"
                        : k.hands === 0
                          ? "0"
                          : k.hands > 1
                            ? `${k.hands}×${k.units}`
                            : `${k.units}u`}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="space-y-1 text-xs text-white/40">
            <p>
              Model: off-the-top edge from rule effects, +0.5% per true count,
              variance of 1.32 units² per hand with 0.48 covariance between
              simultaneous hands, and true count frequencies from{" "}
              {Math.round(18000 / game.decks).toLocaleString()} simulated shoes
              (including the extra hands in your spread and ghost hands). Risk
              of ruin = e^(−2 · EV · bankroll ÷ variance), for an unlimited
              session.
            </p>
            <p>
              Checked against published simulations: for 6 decks, S17, DAS,
              surrender, resplit aces, 75% dealt, the 1-5 and 1-10 presets give
              0.30% and 0.58%, against 0.30% and 0.59% in the{" "}
              <a
                className="underline"
                href="https://wizardofodds.com/games/blackjack/card-counting/high-low/"
                target="_blank"
                rel="noreferrer"
              >
                Wizard of Odds Hi-Lo tables
              </a>{" "}
              (Illustrious 18 + Fab 4). Its edge at each true count is within
              about 0.1% of{" "}
              <a
                className="underline"
                href="https://21trainer.app/articles/player-edge-by-true-count/"
                target="_blank"
                rel="noreferrer"
              >
                a 414 million round simulation
              </a>
              . Spread, penetration and hands per hour move the result far more
              than anything else.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
