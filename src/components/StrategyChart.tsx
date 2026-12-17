import { upLabel } from "@/lib/cards";
import type { Rules } from "@/lib/rules";
import { type ChartCode, UPCARDS, hardCode, pairCode, softCode } from "@/lib/strategy";

const COLORS: Record<string, string> = {
  H: "bg-rose-600/80",
  S: "bg-amber-400/90 text-black",
  P: "bg-sky-600/90",
  D: "bg-emerald-600/90",
  R: "bg-zinc-200 text-black",
};

function cellColor(code: ChartCode) {
  return COLORS[code[0]];
}

function Section({ title, rows }: { title: string; rows: { label: string; codes: ChartCode[] }[] }) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold text-white/70">{title}</h3>
      <table className="w-full border-separate border-spacing-0.5 text-center font-mono text-xs">
        <thead>
          <tr>
            <th />
            {UPCARDS.map((u) => (
              <th key={u} className="py-1 text-white/60">
                {upLabel(u)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th className="pr-2 text-right text-white/70">{r.label}</th>
              {r.codes.map((c, i) => (
                <td key={i} className={`rounded py-1 font-bold ${cellColor(c)}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Full basic strategy chart for the current rules. */
export function StrategyChart({ rules }: { rules: Rules }) {
  const hard = [];
  for (let t = 17; t >= 8; t--) hard.push({ label: t === 17 ? "17+" : t === 8 ? "5-8" : String(t), codes: UPCARDS.map((u) => hardCode(t, u, rules)) });
  const soft = [];
  for (let t = 20; t >= 13; t--) soft.push({ label: `A,${t - 11}`, codes: UPCARDS.map((u) => softCode(t, u, rules)) });
  const pairs = [];
  for (const p of [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) {
    pairs.push({
      label: p === 11 ? "A,A" : `${p},${p}`,
      codes: UPCARDS.map((u) => pairCode(p, u, rules) ?? (p === 5 ? hardCode(10, u, rules) : hardCode(p * 2, u, rules))),
    });
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-xs">
        {[
          ["H", "Hit"],
          ["S", "Stand"],
          ["Dh / Ds", "Double, else hit / stand"],
          ["P", "Split"],
          ["Rh / Rs / Rp", "Surrender, else hit / stand / split"],
        ].map(([c, l]) => (
          <span key={c} className={`rounded px-2 py-1 ${COLORS[c[0]]}`}>
            <b className="font-mono">{c}</b> {l}
          </span>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Hard" rows={hard} />
        <Section title="Soft" rows={soft} />
        <Section title="Pairs" rows={pairs} />
      </div>
    </div>
  );
}
