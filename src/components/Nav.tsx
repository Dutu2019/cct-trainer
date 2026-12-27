"use client";

import { ChevronDown, Spade, Target } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { SECTIONS } from "@/lib/sections";
import { AccountMenu } from "./AccountMenu";
import { RulesPanel } from "./RulesPanel";

const linkCls = (active: boolean) =>
  `flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm whitespace-nowrap ${active ? "bg-emerald-700 text-white" : "text-white/60 hover:bg-white/10 hover:text-white"}`;

function DeviationsMenu({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const items = SECTIONS.filter((s) => s.group === "Deviations");
  const active = items.some((s) => path.startsWith(s.href));
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div ref={ref} className="relative" onMouseLeave={() => setOpen(false)}>
      <button type="button" className={linkCls(active)} onClick={() => setOpen((o) => !o)} onMouseEnter={() => setOpen(true)} title="Deviations">
        <Target className="size-4" />
        <span className="hidden lg:inline">Deviations</span>
        <ChevronDown className="size-3" />
      </button>
      {open && (
        <div className="absolute left-0 z-50 pt-1">
          <div className="w-44 rounded-xl border border-white/10 bg-zinc-900 p-1 shadow-2xl">
            {items.map((s) => (
              <Link key={s.href} href={s.href} onClick={() => setOpen(false)} className={`${linkCls(path.startsWith(s.href))} w-full`}>
                <s.icon className="size-4" /> {s.short}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Nav() {
  const path = usePathname();
  const { status } = useAuth();
  const top = SECTIONS.filter((s) => !s.group);
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-zinc-950/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2">
        <Link href="/" className="flex items-center gap-1.5 font-bold text-white" title="Home">
          <Spade className="size-5 fill-emerald-500 text-emerald-500" />
          <span className="hidden md:inline">CCT</span>
        </Link>
        <nav className="flex flex-1 items-center gap-1">
          <Link href={top[0].href} title={top[0].label} className={linkCls(path.startsWith(top[0].href))}>
            {(() => {
              const I = top[0].icon;
              return <I className="size-4" />;
            })()}
            <span className="hidden lg:inline">{top[0].short}</span>
          </Link>
          <DeviationsMenu path={path} />
          {top.slice(1).map((s) => (
            <Link key={s.href} href={s.href} title={s.label} className={linkCls(path.startsWith(s.href))}>
              <s.icon className="size-4" />
              <span className="hidden lg:inline">{s.short}</span>
            </Link>
          ))}
        </nav>
        {status === "ready" && <RulesPanel />}
        <AccountMenu />
      </div>
    </header>
  );
}
