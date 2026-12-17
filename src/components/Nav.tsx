"use client";

import { Spade } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SECTIONS } from "@/lib/sections";
import { RulesPanel } from "./RulesPanel";


export function Nav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-zinc-950/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2">
        <Link href="/" className="flex items-center gap-1.5 font-bold text-white" title="Home">
          <Spade className="size-5 fill-emerald-500 text-emerald-500" />
          <span className="hidden md:inline">CCT</span>
        </Link>
        <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
          {SECTIONS.map((s) => {
            const active = path.startsWith(s.href);
            return (
              <Link
                key={s.href}
                href={s.href}
                title={s.label}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm whitespace-nowrap ${
                  active ? "bg-emerald-700 text-white" : "text-white/60 hover:bg-white/10 hover:text-white"
                }`}
              >
                <s.icon className="size-4" />
                <span className="hidden lg:inline">{s.short}</span>
              </Link>
            );
          })}
        </nav>
        <RulesPanel />
      </div>
    </header>
  );
}
