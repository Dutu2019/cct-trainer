"use client";

import { BookOpen, Check, Eraser, PencilLine, RotateCcw, ShieldCheck, X } from "lucide-react";
import { useMemo, useState } from "react";
import { ActionIcon } from "@/components/ActionButtons";
import { upLabel } from "@/lib/cards";
import {
  type Deviation,
  type DevKind,
  LEVELS,
  type Level,
  TC_OPTIONS,
  deviationHandLabel,
  deviationsFor,
  indexLabel,
} from "@/lib/deviations";
import { ACTION_NAMES, type Action, UPCARDS } from "@/lib/strategy";
import { useRules } from "@/lib/useRules";

type CellAction = Action | "I";
interface Entry {
  action: CellAction;
  index: number;
}
type RowKind = DevKind | "surrender";
type RowKey = `${RowKind}-${number}`;
const rowKind = (d: Deviation): RowKind => (d.action === "R" ? "surrender" : d.kind);
const rowLabel = (r: { kind: RowKind; total: number }) =>
  r.kind === "surrender" ? `${r.total} sur.` : deviationHandLabel({ kind: r.kind, total: r.total });
const cellKey = (row: RowKey, up: number) => `${row}@${up}`;

const LEVEL_LABEL: Record<Level, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
const KIND_ORDER: Record<RowKind, number> = { insurance: 0, hard: 1, soft: 2, pair: 3, surrender: 4 };

function rowsFor(devs: Deviation[]) {
  const rows = new Map<RowKey, { kind: RowKind; total: number }>();
  for (const d of devs) rows.set(`${rowKind(d)}-${d.total}`, { kind: rowKind(d), total: d.total });
  return [...rows.entries()]
    .map(([key, v]) => ({ key, ...v }))
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.total - a.total);
}

function CellContent({ e }: { e: Entry }) {
  return (
    <span className="flex items-center justify-center gap-0.5">
      {e.action === "I" ? <ShieldCheck className="size-3.5" /> : <ActionIcon action={e.action} className="size-3.5" />}
      <span>{indexLabel(e.index)}</span>
    </span>
  );
}

const ACTION_BG: Record<CellAction, string> = {
  S: "bg-amber-400/90 text-black",
  H: "bg-rose-600/80",
  D: "bg-emerald-600/90",
  P: "bg-sky-600/90",
  R: "bg-zinc-200 text-black",
  I: "bg-violet-600/90",
};

export function ChartsTrainer() {
  const [rules] = useRules();
  const [level, setLevel] = useState<Level>("easy");
  const [mode, setMode] = useState<"learn" | "fill">("learn");
  const [answers, setAnswers] = useState<Record<string, Entry>>({});
  const [checked, setChecked] = useState(false);
  const [editing, setEditing] = useState<{ row: RowKey; kind: RowKind; total: number; up: number } | null>(null);
  const [draftAction, setDraftAction] = useState<CellAction | null>(null);

  const devs = useMemo(() => deviationsFor(level, rules), [level, rules]);
  const rows = useMemo(() => rowsFor(devs), [devs]);
  const truth = useMemo(() => {
    const m: Record<string, Entry> = {};
    for (const d of devs) m[cellKey(`${rowKind(d)}-${d.total}`, d.up)] = { action: d.action, index: d.index };
    return m;
  }, [devs]);

  const reset = () => {
    setAnswers({});
    setChecked(false);
    setEditing(null);
  };

  const score = useMemo(() => {
    if (!checked) return null;
    let right = 0;
    let extra = 0;
    for (const [k, t] of Object.entries(truth)) {
      const a = answers[k];
      if (a && a.action === t.action && a.index === t.index) right++;
    }
    for (const k of Object.keys(answers)) if (!truth[k]) extra++;
    return { right, total: Object.keys(truth).length, extra };
  }, [checked, truth, answers]);

  const pickIndex = (index: number) => {
    if (!editing || !draftAction) return;
    setAnswers((a) => ({ ...a, [cellKey(editing.row, editing.up)]: { action: draftAction, index } }));
    setEditing(null);
    setDraftAction(null);
  };

  const clearCell = () => {
    if (!editing) return;
    setAnswers((a) => {
      const n = { ...a };
      delete n[cellKey(editing.row, editing.up)];
      return n;
    });
    setEditing(null);
    setDraftAction(null);
  };

  const actionsFor = (kind: RowKind): CellAction[] => (kind === "insurance" ? ["I"] : kind === "surrender" ? ["R"] : ["S", "H", "D", "P"]);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-2xl font-bold">Deviation charts</h1>
      <div className="panel flex flex-wrap items-center gap-2">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => {
              setLevel(l);
              reset();
            }}
            className={`chip ${level === l ? "bg-emerald-600" : "bg-white/10 text-white/60"}`}
          >
            {LEVEL_LABEL[l]} <span className="opacity-60">({deviationsFor(l, rules).length})</span>
          </button>
        ))}
        <div className="mx-2 h-6 w-px bg-white/10" />
        <button type="button" onClick={() => { setMode("learn"); reset(); }} className={`chip flex items-center gap-1 ${mode === "learn" ? "bg-emerald-600" : "bg-white/10 text-white/60"}`} title="Study the chart">
          <BookOpen className="size-4" /> Learn
        </button>
        <button type="button" onClick={() => { setMode("fill"); reset(); }} className={`chip flex items-center gap-1 ${mode === "fill" ? "bg-emerald-600" : "bg-white/10 text-white/60"}`} title="Fill the chart from memory">
          <PencilLine className="size-4" /> Fill
        </button>
      </div>

      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-1 text-center font-mono text-sm">
          <thead>
            <tr>
              <th className="w-24 text-left text-xs font-normal text-white/40">You \ Dealer</th>
              {UPCARDS.map((u) => (
                <th key={u} className="w-14 py-1 text-white/70">
                  {upLabel(u)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th className="pr-2 text-left whitespace-nowrap text-white/80">{rowLabel(r)}</th>
                {UPCARDS.map((u) => {
                  const k = cellKey(r.key, u);
                  const t = truth[k];
                  const usable = r.kind !== "insurance" || u === 11;
                  if (!usable) return <td key={u} />;
                  if (mode === "learn") {
                    return (
                      <td key={u} className={`h-9 rounded-md ${t ? ACTION_BG[t.action] : "bg-white/5"}`}>
                        {t && <CellContent e={t} />}
                      </td>
                    );
                  }
                  const a = answers[k];
                  let ring = "";
                  if (checked) {
                    const ok = t && a && a.action === t.action && a.index === t.index;
                    if (ok) ring = "ring-2 ring-emerald-400";
                    else if (t || a) ring = "ring-2 ring-rose-500";
                  }
                  const isEditing = editing && editing.row === r.key && editing.up === u;
                  return (
                    <td key={u} className="h-9 p-0">
                      <button
                        type="button"
                        disabled={checked}
                        onClick={() => {
                          setEditing({ row: r.key, kind: r.kind, total: r.total, up: u });
                          setDraftAction(r.kind === "insurance" ? "I" : r.kind === "surrender" ? "R" : (a?.action ?? null));
                        }}
                        className={`flex h-9 w-full flex-col items-center justify-center rounded-md ${a ? ACTION_BG[a.action] : "bg-white/5 hover:bg-white/15"} ${ring} ${isEditing ? "outline-2 outline-white" : ""}`}
                      >
                        {a && <CellContent e={a} />}
                      </button>
                      {checked && t && !(a && a.action === t.action && a.index === t.index) && (
                        <div className="mt-0.5 rounded bg-emerald-900/80 text-[10px] text-emerald-200">
                          <CellContent e={t} />
                        </div>
                      )}
                      {checked && !t && a && <div className="mt-0.5 rounded bg-rose-900/80 text-[10px] text-rose-200">none</div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {mode === "learn" && (
        <div className="panel text-sm text-white/70">
          <p>
            Each cell reads: make this play when the true count is <b>at or above</b> the number. Below it, play basic strategy (or hit, if basic strategy already
            makes this play). Surrender indices come before the others when surrender is allowed.
          </p>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {devs.map((d) => (
              <li key={d.id} className="flex items-center gap-2 font-mono">
                <span className={`rounded px-1.5 ${ACTION_BG[d.action]}`}>
                  <CellContent e={d} />
                </span>
                {deviationHandLabel(d)} v {upLabel(d.up)}
                <span className="text-xs text-white/40">{d.action === "I" ? "Insurance" : ACTION_NAMES[d.action]} · {d.group}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {mode === "fill" && editing && !checked && (
        <div className="panel space-y-3">
          <div className="text-sm text-white/60">
            {rowLabel(editing)} vs {upLabel(editing.up)}
          </div>
          <div className="flex flex-wrap gap-2">
            {actionsFor(editing.kind).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setDraftAction(a)}
                title={a === "I" ? "Insurance" : ACTION_NAMES[a]}
                className={`flex size-12 items-center justify-center rounded-xl border-2 ${draftAction === a ? "border-white " + ACTION_BG[a] : "border-white/10 bg-white/10"}`}
              >
                {a === "I" ? <ShieldCheck className="size-6" /> : <ActionIcon action={a} className="size-6" />}
              </button>
            ))}
            <button type="button" onClick={clearCell} title="No deviation here" className="flex size-12 items-center justify-center rounded-xl border-2 border-white/10 bg-white/10">
              <Eraser className="size-6" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {TC_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                disabled={!draftAction}
                onClick={() => pickIndex(n)}
                className="w-12 rounded-lg bg-white/10 py-2 font-mono font-semibold hover:bg-emerald-600 disabled:opacity-30"
              >
                {indexLabel(n)}
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === "fill" && (
        <div className="flex items-center gap-3">
          {!checked ? (
            <button type="button" className="btn-primary" onClick={() => { setChecked(true); setEditing(null); }}>
              <Check className="size-4" /> Check
            </button>
          ) : (
            <button type="button" className="btn-ghost" onClick={reset}>
              <RotateCcw className="size-4" /> Try again
            </button>
          )}
          {score && (
            <div className="flex items-center gap-4 font-mono">
              <span className="text-2xl font-bold text-emerald-300">
                {score.right}/{score.total}
              </span>
              {score.extra > 0 && (
                <span className="flex items-center gap-1 text-rose-300">
                  <X className="size-4" /> {score.extra} extra
                </span>
              )}
            </div>
          )}
          {!checked && <span className="text-sm text-white/40">Click a cell, pick the play, then the true count. Leave cells with no deviation empty.</span>}
        </div>
      )}
    </div>
  );
}
