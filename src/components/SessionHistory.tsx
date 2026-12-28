"use client";

import { BadgeCheck, History, Repeat } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { LEVEL_LABEL, signed } from "@/lib/deviations";
import {
  COUNT_MODE_LABEL,
  type ChartsSummary,
  type CountSummary,
  type DrillSummary,
  type SessionKind,
  type StoredSession,
  type TableSummary,
  useHistory,
} from "@/lib/history";

interface Column<S> {
  label: string;
  cell: (s: S) => ReactNode;
  right?: boolean;
  title?: string;
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");
const tone = (p: number) => (p >= 0.9 ? "text-emerald-300" : p >= 0.7 ? "text-amber-300" : "text-rose-300");
const Score = ({ a, b }: { a: number; b: number }) => <span className={b ? tone(a / b) : "text-white/40"}>{pct(a, b)}</span>;
const Rules = ({ r }: { r: string }) => <span className="text-xs text-white/60">{r}</span>;

function duration(sec: number) {
  const m = Math.floor(sec / 60);
  return m ? `${m}m ${String(Math.round(sec % 60)).padStart(2, "0")}s` : `${Math.round(sec)}s`;
}

const drillCols = (withLevel: boolean): Column<DrillSummary>[] => [
  { label: "Rules", cell: (s) => <Rules r={s.rules} /> },
  ...(withLevel
    ? [
        { label: "Chart", cell: (s: DrillSummary) => (s.level ? LEVEL_LABEL[s.level] : "-") },
        { label: "Sees", cell: (s: DrillSummary) => (s.view === "rc" ? "RC" : "TC") },
      ]
    : [{ label: "Types", cell: (s: DrillSummary) => <span className="text-xs text-white/60">{s.types?.map((t) => t[0].toUpperCase() + t.slice(1)).join(", ")}</span> }]),
  {
    label: "Hands",
    right: true,
    cell: (s) => (
      <span className="inline-flex items-center gap-1">
        {s.retry && <Repeat className="size-3 text-white/40" aria-label="Replay of missed hands" />}
        {s.hands}
      </span>
    ),
  },
  { label: "Decisions", right: true, cell: (s) => s.decisions },
  { label: "Missed", right: true, cell: (s) => <span className={s.missed ? "text-rose-300" : "text-white/40"}>{s.missed}</span> },
  { label: "Score", right: true, cell: (s) => <Score a={s.correct} b={s.decisions} /> },
];

export const COLUMNS: { [K in SessionKind]: Column<StoredSession<K>["summary"]>[] } = {
  basic: drillCols(false),
  deviations: drillCols(true),
  charts: [
    { label: "Rules", cell: (s: ChartsSummary) => <Rules r={s.rules} /> },
    { label: "Chart", cell: (s: ChartsSummary) => LEVEL_LABEL[s.level] },
    { label: "Right", right: true, cell: (s: ChartsSummary) => `${s.right}/${s.total}` },
    { label: "Extra", right: true, title: "Cells marked that have no deviation", cell: (s: ChartsSummary) => <span className={s.extra ? "text-rose-300" : "text-white/40"}>{s.extra}</span> },
    { label: "Score", right: true, cell: (s: ChartsSummary) => <Score a={s.right} b={s.total} /> },
  ],
  count: [
    { label: "Rules", cell: (s: CountSummary) => <Rules r={s.rules} /> },
    { label: "Practice", cell: (s: CountSummary) => COUNT_MODE_LABEL[s.mode ?? "both"] },
    { label: "Time", right: true, cell: (s: CountSummary) => duration(s.seconds) },
    { label: "Speed", right: true, title: "Seconds per card", cell: (s: CountSummary) => `${(s.speedMs / 1000).toFixed(2)}s` },
    { label: "Players", right: true, cell: (s: CountSummary) => s.players },
    { label: "Asked", right: true, cell: (s: CountSummary) => s.asked },
    { label: "RC right", right: true, cell: (s: CountSummary) => <Score a={s.rcOk} b={s.mode === "decks" ? 0 : s.asked} /> },
    { label: "Decks right", right: true, cell: (s: CountSummary) => <Score a={s.decksOk} b={s.mode === "count" ? 0 : s.asked} /> },
  ],
  table: [
    { label: "Rules", cell: (s: TableSummary) => <Rules r={s.rules} /> },
    {
      label: "Chart",
      cell: (s: TableSummary) => (
        <span className="inline-flex items-center gap-1">
          {LEVEL_LABEL[s.level]}
          {s.official && <BadgeCheck className="size-3.5 text-amber-200" aria-label="Official" />}
        </span>
      ),
    },
    { label: "Hands", right: true, cell: (s: TableSummary) => (s.complete ? s.hands : <span title="Stopped early">{s.hands}*</span>) },
    { label: "Plays", right: true, cell: (s: TableSummary) => <Score a={s.playsOk} b={s.plays} /> },
    { label: "Missed", right: true, cell: (s: TableSummary) => <span className={s.plays - s.playsOk ? "text-rose-300" : "text-white/40"}>{s.plays - s.playsOk}</span> },
    { label: "Bets", right: true, cell: (s: TableSummary) => (s.betting ? <Score a={s.betsOk} b={s.bets} /> : <span className="text-white/40">-</span>) },
    {
      label: "Units",
      right: true,
      cell: (s: TableSummary) => <span className={s.units >= 0 ? "text-emerald-300" : "text-rose-300"}>{signed(s.units, s.units % 1 ? 1 : 0)}</span>,
    },
  ],
};

/** A table of saved sessions of one kind. */
export function HistoryTable<K extends SessionKind>({
  kind,
  sessions,
}: {
  kind: K;
  sessions: StoredSession<K>[];
}) {
  const cols = COLUMNS[kind] as Column<StoredSession<K>["summary"]>[];
  const date = (x: StoredSession<K>) => new Date(x.created_at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
  return (
    <>
      <div className="space-y-2 lg:hidden">
        {sessions.map((x) => (
          <div key={x.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="mb-2 font-mono text-xs text-white/50">{date(x)}</div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
              {cols.map((c) => (
                <div key={c.label} className="min-w-0">
                  <dt className="text-[11px] text-white/40">{c.label}</dt>
                  <dd className="break-words font-mono text-sm">{c.cell(x.summary)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-white/50">
            <tr>
              <th className="py-1 pr-3">Date</th>
              {cols.map((c) => (
                <th key={c.label} title={c.title} className={`pr-3 ${c.right ? "text-right" : ""}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono">
            {sessions.map((x) => (
              <tr key={x.id} className="border-t border-white/5">
                <td className="py-1.5 pr-3 whitespace-nowrap">{date(x)}</td>
                {cols.map((c) => (
                  <td key={c.label} className={`pr-3 whitespace-nowrap ${c.right ? "text-right" : ""}`}>
                    {c.cell(x.summary)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** The signed-in user's past sessions of one kind, shown at the bottom of each trainer page. */
export function SessionHistory({ kind, note }: { kind: SessionKind; note?: ReactNode }) {
  const { user } = useAuth();
  const { sessions, error } = useHistory(kind, user?.id);
  return (
    <section className="panel space-y-2">
      <h2 className="flex items-center gap-2 font-semibold">
        <History className="size-4" /> History
        {sessions && sessions.length > 0 && <span className="text-sm font-normal text-white/40">{sessions.length}</span>}
      </h2>
      {note && <div className="text-xs text-white/50">{note}</div>}
      {error ? (
        <p className="text-sm text-rose-300">Could not load your history: {error}</p>
      ) : sessions === null ? (
        <p className="text-sm text-white/40">Loading…</p>
      ) : sessions.length === 0 ? (
        <p className="text-sm text-white/40">No sessions yet. Finished sessions show up here.</p>
      ) : (
        <HistoryTable kind={kind} sessions={sessions} />
      )}
    </section>
  );
}
