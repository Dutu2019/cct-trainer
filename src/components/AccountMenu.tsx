"use client";

import { LogIn, LogOut, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

/** Avatar button in the header: who is signed in, admin link, sign out. */
export function AccountMenu() {
  const { status, user, profile } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  if (status === "loading") return <div className="size-8" />;
  if (status === "signedOut")
    return (
      <Link href="/login" className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-sm text-white hover:bg-emerald-600" title="Sign in">
        <LogIn className="size-4" />
        <span className="hidden sm:inline">Sign in</span>
      </Link>
    );

  const name = profile?.name ?? (user?.user_metadata?.full_name as string | undefined) ?? user?.email ?? "Account";
  const avatar = profile?.avatar_url ?? (user?.user_metadata?.avatar_url as string | undefined);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex size-8 items-center justify-center overflow-hidden rounded-full bg-white/10 ring-emerald-500 hover:ring-2" title={name}>
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote avatar, no optimizer on Workers
          <img src={avatar} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
        ) : (
          <UserRound className="size-4" />
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-1 w-56 rounded-xl border border-white/10 bg-zinc-900 p-1 shadow-2xl">
          <div className="px-3 py-2 text-sm">
            <div className="truncate font-semibold">{name}</div>
            {user?.email && <div className="truncate text-xs text-white/50">{user.email}</div>}
          </div>
          {profile?.is_admin && (
            <Link href="/admin" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/80 hover:bg-white/10">
              <ShieldCheck className="size-4" /> Admin
            </Link>
          )}
          <button
            type="button"
            onClick={async () => {
              setOpen(false);
              await supabase().auth.signOut();
              router.replace("/");
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/80 hover:bg-white/10"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
