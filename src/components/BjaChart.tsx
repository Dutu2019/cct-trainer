import type { ReactNode } from "react";
import { upLabel } from "@/lib/cards";
import type { DevKind } from "@/lib/deviations";
import type { Rules } from "@/lib/rules";
import { UPCARDS, hardCode, pairCode, softCode } from "@/lib/strategy";

/** Colors from the Blackjack Apprenticeship charts. */
export const BJA = {
  green: "#22b573",
  teal: "#3cb8b0",
  yellow: "#f2c41c",
  white: "#ffffff",
  header: "#8e9094",
  sub: "#dedede",
  red: "#e5383b",
  text: "#2b2b2b",
};

export type CellCode = "Y" | "Y/N" | "N" | "H" | "S" | "D" | "Ds" | "SUR" | "";

export function codeColor(c: CellCode): string {
  switch (c) {
    case "Y":
    case "D":
    case "SUR":
      return BJA.green;
    case "Y/N":
    case "Ds":
      return BJA.teal;
    case "S":
      return BJA.yellow;
    default:
      return BJA.white;
  }
}

export interface ChartCell {
  key: string;
  kind: Exclude<DevKind, "insurance">;
  total: number;
  up: number;
  code: CellCode;
}

export const cellKey = (kind: DevKind, total: number, up: number) => `${kind}-${total}@${up}`;

function pairCell(p: number, up: number, r: Rules): CellCode {
  const withDas = pairCode(p, up, { ...r, das: true, surrender: false });
  const noDas = pairCode(p, up, { ...r, das: false, surrender: false });
  if (withDas === "P" && noDas === "P") return "Y";
  if (withDas === "P") return "Y/N";
  return "N";
}

function playCell(code: string): CellCode {
  if (code === "Dh") return "D";
  if (code === "Ds") return "Ds";
  if (code === "S" || code === "Rs") return "S";
  return "H";
}

export interface Section {
  title: string;
  kind: ChartCell["kind"];
  rows: { label: string; cells: ChartCell[] }[];
}

export function chartSections(r: Rules): Section[] {
  const noSur = { ...r, surrender: false };
  const mk = (kind: ChartCell["kind"], total: number, code: (up: number) => CellCode) =>
    UPCARDS.map((up) => ({ key: cellKey(kind, total, up), kind, total, up, code: code(up) }));
  const sections: Section[] = [
    {
      title: "Pair splitting",
      kind: "pair",
      rows: [11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((p) => ({
        label: p === 11 ? "A,A" : p === 10 ? "T,T" : `${p},${p}`,
        cells: mk("pair", p, (up) => pairCell(p, up, r)),
      })),
    },
    {
      title: "Soft totals",
      kind: "soft",
      rows: [20, 19, 18, 17, 16, 15, 14, 13].map((t) => ({ label: `A,${t - 11}`, cells: mk("soft", t, (up) => playCell(softCode(t, up, r))) })),
    },
    {
      title: "Hard totals",
      kind: "hard",
      rows: [17, 16, 15, 14, 13, 12, 11, 10, 9, 8].map((t) => ({ label: String(t), cells: mk("hard", t, (up) => playCell(hardCode(t, up, noSur))) })),
    },
  ];
  if (r.surrender) {
    const rows = [17, 16, 15, 14].map((t) => ({
      label: String(t),
      cells: mk("surrender", t, (up) => {
        const c = hardCode(t, up, r);
        return c === "Rh" || c === "Rs" ? "SUR" : "";
      }),
    }));
    if (r.h17) rows.push({ label: "8,8", cells: mk("surrender", 88, (up) => (pairCode(8, up, r) === "Rp" ? "SUR" : "")) });
    sections.push({ title: "Late surrender", kind: "surrender", rows });
  }
  return sections;
}

const LEGENDS: Record<ChartCell["kind"], [CellCode, string][]> = {
  pair: [
    ["Y", "Split the pair"],
    ["Y/N", "Split if double after split is offered, otherwise don't"],
    ["N", "Don't split the pair"],
  ],
  soft: [
    ["H", "Hit"],
    ["S", "Stand"],
    ["D", "Double if allowed, otherwise hit"],
    ["Ds", "Double if allowed, otherwise stand"],
  ],
  hard: [
    ["H", "Hit"],
    ["S", "Stand"],
    ["D", "Double if allowed, otherwise hit"],
  ],
  surrender: [["SUR", "Surrender"]],
};

/**
 * A strategy chart laid out like the BJA charts. `overlay` can replace a
 * cell's text (e.g. a red index), `onCell` makes cells clickable, and
 * `ring` outlines cells (quiz results).
 */
export function BjaChart({
  rules,
  overlay,
  tint,
  onCell,
  ring,
  insurance,
  legend = true,
}: {
  rules: Rules;
  overlay?: (c: ChartCell) => ReactNode | null;
  /** Replaces a cell's color code (e.g. with the deviation play's color). */
  tint?: (c: ChartCell) => CellCode | null;
  onCell?: (c: ChartCell) => void;
  ring?: (c: ChartCell) => string | null;
  /** Content of the insurance bar. */
  insurance?: ReactNode;
  legend?: boolean;
}) {
  const sections = chartSections(rules);
  return (
    <div className="space-y-3 rounded-xl p-2 text-sm" style={{ color: BJA.text }}>
      <div className="grid gap-3 xl:grid-cols-2">
        {sections.map((s) => (
          <div key={s.title} className="overflow-hidden rounded-lg bg-white">
            <div className="py-1.5 text-center text-sm font-bold tracking-wider text-white uppercase" style={{ background: BJA.header }}>
              {s.title}
            </div>
            <div className="py-0.5 text-center text-[11px] font-semibold tracking-wider uppercase" style={{ background: BJA.sub }}>
              Dealer upcard
            </div>
            <table className="w-full table-fixed border-collapse text-center">
              <colgroup>
                <col className="w-12" />
                {UPCARDS.map((u) => (
                  <col key={u} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th className="border border-zinc-400" style={{ background: BJA.sub }} />
                  {UPCARDS.map((u) => (
                    <th key={u} className="border border-zinc-400 py-0.5 text-xs font-semibold" style={{ background: BJA.sub }}>
                      {upLabel(u)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.rows.map((row) => (
                  <tr key={row.label}>
                    <th className="border border-zinc-400 px-1 text-xs font-semibold whitespace-nowrap" style={{ background: BJA.sub }}>
                      {row.label}
                    </th>
                    {row.cells.map((c) => {
                      const o = overlay?.(c);
                      const rg = ring?.(c);
                      const inner = o ?? c.code;
                      const bg = codeColor(tint?.(c) ?? c.code);
                      return (
                        <td key={c.key} className="h-7 border border-zinc-400 p-0 text-xs font-medium" style={{ background: bg }}>
                          {onCell ? (
                            <button type="button" onClick={() => onCell(c)} className={`flex h-7 w-full items-center justify-center hover:brightness-90 ${rg ?? ""}`} style={{ background: bg }}>
                              {inner}
                            </button>
                          ) : (
                            <div className={`flex h-7 items-center justify-center ${rg ?? ""}`}>{inner}</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {legend && (
              <div className="border-t border-zinc-300">
                {LEGENDS[s.kind].map(([code, text]) => (
                  <div key={code} className="flex items-stretch border-b border-zinc-300 text-xs last:border-b-0">
                    <div className="w-12 shrink-0 py-1 text-center font-semibold" style={{ background: codeColor(code) }}>
                      {code}
                    </div>
                    <div className="px-2 py-1">{text}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="rounded-lg py-2 text-center text-sm font-bold tracking-wider text-white uppercase" style={{ background: BJA.header }}>
        {insurance ?? "Insurance or even money: don't take"}
      </div>
    </div>
  );
}
