"use client";

import { BookOpen, Check, Eraser, PencilLine, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { ActionIcon } from "@/components/ActionButtons";
import {
  BJA,
  BjaChart,
  type CellCode,
  type ChartCell,
  cellKey,
} from "@/components/BjaChart";
import { upLabel } from "@/lib/cards";
import {
  type Dir,
  INDEX_OPTIONS,
  LEVELS,
  LEVEL_LABEL,
  type Level,
  deviationHandLabel,
  deviationsFor,
  indexLabel,
} from "@/lib/deviations";
import { SessionHistory } from "@/components/SessionHistory";
import { saveSession } from "@/lib/history";
import { useSettings } from "@/lib/persist";
import { rulesLabel } from "@/lib/rules";
import { ACTION_NAMES, type Action } from "@/lib/strategy";
import { useRules } from "@/lib/useRules";

interface Entry {
  action: Action | "I";
  index: number;
  dir: Dir;
}
type Target = {
  key: string;
  kind: ChartCell["kind"] | "insurance";
  total: number;
  up: number;
};

const INS_KEY = cellKey("insurance", 0, 11);
const DEFAULTS = { level: "easy" as Level, mode: "learn" as "learn" | "fill" };

const same = (a?: Entry, b?: Entry) =>
  !!a && !!b && a.action === b.action && a.index === b.index && a.dir === b.dir;

function Index({ e, small = false }: { e: Entry; small?: boolean }) {
  return (
    <span
      className={`rounded bg-white px-1 font-bold ${small ? "text-[10px]" : "text-xs"}`}
      style={{ color: BJA.red }}
    >
      {indexLabel(e.index, e.dir)}
    </span>
  );
}

/** Chart color code for the play a deviation switches to. */
function tintFor(kind: string, e: Entry): CellCode {
  switch (e.action) {
    case "S":
      return "S";
    case "D":
      return kind === "soft" ? "Ds" : "D";
    case "P":
      return "Y";
    case "R":
      return e.dir === "+" ? "SUR" : "";
    default:
      return "H";
  }
}

function targetLabel(t: Target) {
  if (t.kind === "insurance") return "Insurance";
  if (t.kind === "surrender")
    return `Surrender ${t.total === 88 ? "8,8" : t.total} vs ${upLabel(t.up)}`;
  return `${deviationHandLabel({ kind: t.kind, total: t.total })} vs ${upLabel(t.up)}`;
}

/** Action options for a cell; pairs, surrender and insurance have a single implied action. */
function actionsFor(kind: Target["kind"]): (Action | "I")[] {
  if (kind === "insurance") return ["I"];
  if (kind === "pair") return ["P"];
  if (kind === "surrender") return ["R"];
  return ["H", "S", "D"];
}

export function ChartsTrainer() {
  const [rules] = useRules();
  const [{ level, mode }, set] = useSettings("cct-charts", DEFAULTS);
  const [answers, setAnswers] = useState<Record<string, Entry>>({});
  const [checked, setChecked] = useState(false);
  const [editing, setEditing] = useState<Target | null>(null);
  const [draftAction, setDraftAction] = useState<Action | "I" | null>(null);

  const devs = useMemo(() => deviationsFor(level, rules), [level, rules]);
  const truth = useMemo(() => {
    const m: Record<string, Entry> = {};
    for (const d of devs)
      m[cellKey(d.kind, d.total, d.up)] = {
        action: d.action,
        index: d.index,
        dir: d.dir,
      };
    return m;
  }, [devs]);

  const reset = () => {
    setAnswers({});
    setChecked(false);
    setEditing(null);
  };

  const score = useMemo(() => {
    if (!checked) return null;
    const right = Object.entries(truth).filter(([k, t]) =>
      same(answers[k], t),
    ).length;
    const extra = Object.keys(answers).filter((k) => !truth[k]).length;
    return { right, total: Object.keys(truth).length, extra };
  }, [checked, truth, answers]);

  const open = (t: Target) => {
    if (checked) return;
    const acts = actionsFor(t.kind);
    setEditing(t);
    setDraftAction(
      acts.length === 1 ? acts[0] : (answers[t.key]?.action ?? null),
    );
  };

  const pick = (index: number, dir: Dir) => {
    if (!editing || !draftAction) return;
    setAnswers((a) => ({
      ...a,
      [editing.key]: { action: draftAction, index, dir },
    }));
    setEditing(null);
  };

  const clearCell = () => {
    if (!editing) return;
    setAnswers((a) => {
      const n = { ...a };
      delete n[editing.key];
      return n;
    });
    setEditing(null);
  };

  const overlay = (c: { key: string }) => {
    if (mode === "learn") {
      const t = truth[c.key];
      return t ? (
        <span title={t.action === "I" ? "Insure" : ACTION_NAMES[t.action]}>
          <Index e={t} />
        </span>
      ) : null;
    }
    const a = answers[c.key];
    const t = truth[c.key];
    if (checked && (a || t) && !same(a, t)) {
      return (
        <span className="flex flex-col leading-none">
          {a ? (
            <span className="line-through opacity-60">
              <Index e={a} small />
            </span>
          ) : null}
          {t ? (
            <span className="flex items-center justify-center gap-0.5 text-[10px] font-bold text-black">
              {t.action !== "I" &&
                actionsFor(c.key.split("-")[0] as Target["kind"]).length >
                  1 && <ActionIcon action={t.action} className="size-2.5" />}
              {indexLabel(t.index, t.dir)}
            </span>
          ) : (
            <span className="text-[10px] font-bold text-black">none</span>
          )}
        </span>
      );
    }
    if (!a) return null;
    return (
      <span className="flex items-center gap-0.5">
        {a.action !== "I" &&
          actionsFor(c.key.split("-")[0] as Target["kind"]).length > 1 && (
            <ActionIcon action={a.action} className="size-3" />
          )}
        <Index e={a} />
      </span>
    );
  };

  const tint = (c: ChartCell) => {
    const e = mode === "learn" ? truth[c.key] : answers[c.key];
    return e ? tintFor(c.kind, e) : null;
  };

  const ring = (c: { key: string }) => {
    if (mode !== "fill") return null;
    if (editing?.key === c.key)
      return "outline-3 -outline-offset-3 outline-black";
    if (!checked) return null;
    const a = answers[c.key];
    const t = truth[c.key];
    if (!a && !t) return null;
    return same(a, t)
      ? "outline-3 -outline-offset-3 outline-emerald-700"
      : "outline-3 -outline-offset-3 outline-red-600";
  };

  const insTruth = truth[INS_KEY];
  const insBar =
    mode === "learn" ? (
      <span>
        Insurance or even money:{" "}
        {insTruth ? (
          <>
            take at{" "}
            <span style={{ color: BJA.red }}>
              {indexLabel(insTruth.index, insTruth.dir)}
            </span>
          </>
        ) : (
          "don't take"
        )}
      </span>
    ) : (
      <button
        type="button"
        onClick={() =>
          open({ key: INS_KEY, kind: "insurance", total: 0, up: 11 })
        }
        className={`w-full uppercase ${ring({ key: INS_KEY }) ?? ""}`}
      >
        Insurance or even money: take at{" "}
        {answers[INS_KEY] ? (
          <span style={{ color: BJA.red }}>
            {indexLabel(answers[INS_KEY].index, answers[INS_KEY].dir)}
          </span>
        ) : (
          "?"
        )}
        {checked && !same(answers[INS_KEY], insTruth) && insTruth && (
          <span className="ml-2 text-black">
            ({indexLabel(insTruth.index, insTruth.dir)})
          </span>
        )}
      </button>
    );

  const chip = (on: boolean) =>
    `chip flex items-center gap-1 ${on ? "bg-emerald-600" : "bg-white/10 text-white/60"}`;

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-40">
      <h1 className="text-2xl font-bold">Deviation charts</h1>
      <div className="panel flex flex-wrap items-center gap-2">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => {
              set({ level: l });
              reset();
            }}
            className={chip(level === l)}
          >
            {LEVEL_LABEL[l]}{" "}
            <span className="opacity-60">{deviationsFor(l, rules).length}</span>
          </button>
        ))}
        <div className="mx-2 h-6 w-px bg-white/10" />
        <button
          type="button"
          onClick={() => {
            set({ mode: "learn" });
            reset();
          }}
          className={chip(mode === "learn")}
          title="Study the chart"
        >
          <BookOpen className="size-4" /> Learn
        </button>
        <button
          type="button"
          onClick={() => {
            set({ mode: "fill" });
            reset();
          }}
          className={chip(mode === "fill")}
          title="Fill the chart from memory"
        >
          <PencilLine className="size-4" /> Fill
        </button>
        <span className="ml-auto font-mono text-xs text-white/40">
          {rules.h17 ? "H17" : "S17"} chart
        </span>
      </div>

      <BjaChart
        rules={rules}
        overlay={overlay}
        tint={tint}
        ring={ring}
        onCell={mode === "fill" ? open : undefined}
        insurance={insBar}
      />

      <div className="panel grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["4+", "Deviate at true count +4 and above"],
          ["-1-", "Deviate at true count -1 and below"],
          ["0+", "Deviate at any positive count"],
          ["0-", "Deviate at any negative count"],
        ].map(([k, v]) => (
          <div key={k} className="flex items-center gap-2">
            <span
              className="w-8 rounded bg-white text-center font-bold"
              style={{ color: BJA.red }}
            >
              {k}
            </span>
            <span className="text-white/70">{v}</span>
          </div>
        ))}
        <div className="text-xs text-white/40 sm:col-span-2 lg:col-span-4">
          True counts are rounded down. In surrender rows, a + index means
          surrender, a - index means don&apos;t surrender. Expert adds
          Illustrious 18 and Fab 4 plays that the BJA chart leaves out.
        </div>
      </div>

      {mode === "fill" && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-zinc-950/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-3 py-3">
            {editing && !checked ? (
              <>
                <span className="w-40 text-sm font-semibold">
                  {targetLabel(editing)}
                </span>
                {actionsFor(editing.kind).length > 1 && (
                  <div className="flex gap-1">
                    {actionsFor(editing.kind).map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setDraftAction(a)}
                        title={a === "I" ? "Insure" : ACTION_NAMES[a]}
                        className={`flex size-10 items-center justify-center rounded-lg border-2 ${draftAction === a ? "border-white bg-emerald-600" : "border-white/10 bg-white/10"}`}
                      >
                        {a !== "I" && (
                          <ActionIcon action={a} className="size-5" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-1">
                  {INDEX_OPTIONS.map((o) => (
                    <button
                      key={`${o.index}${o.dir}`}
                      type="button"
                      disabled={!draftAction}
                      onClick={() => pick(o.index, o.dir)}
                      className="w-11 rounded-lg bg-white py-1.5 font-mono text-sm font-bold disabled:opacity-30"
                      style={{ color: BJA.red }}
                    >
                      {indexLabel(o.index, o.dir)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={clearCell}
                    title="No deviation"
                    className="flex w-11 items-center justify-center rounded-lg bg-white/10"
                  >
                    <Eraser className="size-4" />
                  </button>
                </div>
              </>
            ) : !checked ? (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    setChecked(true);
                    setEditing(null);
                    const right = Object.entries(truth).filter(([k, t]) => same(answers[k], t)).length;
                    const total = Object.keys(truth).length;
                    const extra = Object.keys(answers).filter((k) => !truth[k]).length;
                    void saveSession(
                      "charts",
                      { rules: rulesLabel(rules), level, right, total, extra, pct: total ? right / total : 1 },
                      { answers },
                    );
                  }}
                >
                  <Check className="size-4" /> Check
                </button>
                <span className="text-sm text-white/50">
                  Click each cell that has a deviation, pick the play and the
                  index.
                </span>
              </>
            ) : (
              <>
                <button type="button" className="btn-ghost" onClick={reset}>
                  <RotateCcw className="size-4" /> Try again
                </button>
                {score && (
                  <span className="font-mono text-2xl font-bold text-emerald-300">
                    {score.right}/{score.total}
                    {score.extra > 0 && (
                      <span className="ml-3 text-base text-rose-300">
                        {score.extra} extra
                      </span>
                    )}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      )}
      <SessionHistory kind="charts" note="Saved each time you check a filled-in chart." />
    </div>
  );
}
