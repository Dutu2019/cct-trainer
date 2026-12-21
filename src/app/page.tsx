import Link from "next/link";
import { SignInBanner } from "@/components/SignInBanner";
import { SECTIONS } from "@/lib/sections";

const BLURBS: Record<string, string> = {
  "/basic-strategy": "Play the right move for each starting hand.",
  "/charts": "Learn the index plays, then fill the chart from memory.",
  "/deviation-drills": "Play hands with the count in front of you.",
  "/count": "Keep the running count and judge the shoe.",
  "/casino": "A full table: count, bet and play.",
  "/ev": "Your edge and risk of ruin for a real game.",
};

export default function Home() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Card counting trainer</h1>
      <SignInBanner />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((s) => (
          <Link key={s.href} href={s.href} className="panel group flex gap-4 transition hover:border-emerald-400/60">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-emerald-700/60 group-hover:bg-emerald-600">
              <s.icon className="size-7" />
            </div>
            <div>
              <div className="font-semibold">{s.label}</div>
              <div className="text-sm text-white/60">{BLURBS[s.href]}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
