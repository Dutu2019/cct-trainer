"use client";

import { ShieldCheck, UserRound, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { HistoryTable } from "@/components/SessionHistory";
import type { Profile } from "@/lib/auth";
import { KINDS, KIND_LABEL, type SessionKind, useHistory } from "@/lib/history";
import { supabase } from "@/lib/supabase";

interface ProfileRow extends Profile {
  created_at: string;
}
interface StatRow {
  user_id: string;
  kind: SessionKind;
  sessions: number;
  last_at: string;
}
interface UserRow extends ProfileRow {
  total: number;
  byKind: Partial<Record<SessionKind, number>>;
  last: string | null;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }) : "-");

/** Admin only: every user, and the session history of the one picked. */
export function AdminDashboard() {
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    const db = supabase();
    Promise.all([
      db.from("profiles").select("id,email,name,avatar_url,is_admin,created_at").order("created_at", { ascending: true }),
      db.from("session_stats").select("user_id,kind,sessions,last_at"),
    ]).then(([p, st]) => {
      if (p.error || st.error) {
        setError((p.error ?? st.error)!.message);
        return;
      }
      const stats = st.data as StatRow[];
      const rows = (p.data as ProfileRow[]).map((u) => {
        const mine = stats.filter((x) => x.user_id === u.id);
        const last = mine.reduce<string | null>((m, x) => (!m || x.last_at > m ? x.last_at : m), null);
        return {
          ...u,
          total: mine.reduce((n, x) => n + x.sessions, 0),
          byKind: Object.fromEntries(mine.map((x) => [x.kind, x.sessions])),
          last,
        };
      });
      rows.sort((a, b) => (b.last ?? "").localeCompare(a.last ?? ""));
      setUsers(rows);
      setPicked((cur) => cur ?? rows[0]?.id ?? null);
    });
  }, []);

  const user = useMemo(() => users?.find((u) => u.id === picked) ?? null, [users, picked]);

  if (error) return <p className="text-rose-300">Could not load users: {error}</p>;

  return (
    <div className="space-y-4">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <Users className="size-6" /> Users
        {users && <span className="text-base font-normal text-white/40">{users.length}</span>}
      </h1>
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <div className="panel max-h-[75vh] space-y-1 overflow-y-auto p-2">
          {users === null && <p className="p-2 text-sm text-white/40">Loading…</p>}
          {users?.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => setPicked(u.id)}
              className={`flex w-full items-center gap-3 rounded-xl p-2 text-left ${u.id === picked ? "bg-emerald-700/60" : "hover:bg-white/5"}`}
            >
              <Avatar url={u.avatar_url} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 truncate text-sm font-semibold">
                  {u.name ?? u.email ?? "No name"}
                  {u.is_admin && <ShieldCheck className="size-3.5 shrink-0 text-amber-200" aria-label="Admin" />}
                </div>
                <div className="truncate text-xs text-white/50">{u.email}</div>
              </div>
              <div className="text-right font-mono text-xs text-white/60">
                <div>{u.total}</div>
                <div className="text-white/30">{u.last ? new Date(u.last).toLocaleDateString() : ""}</div>
              </div>
            </button>
          ))}
        </div>
        {user && <UserDetail user={user} />}
      </div>
    </div>
  );
}

function Avatar({ url }: { url: string | null }) {
  return (
    <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote avatar
        <img src={url} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
      ) : (
        <UserRound className="size-4" />
      )}
    </div>
  );
}

function UserDetail({ user }: { user: UserRow }) {
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-4">
        <Avatar url={user.avatar_url} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{user.name ?? "No name"}</div>
          <div className="break-all text-sm text-white/50">{user.email}</div>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          <span className="text-white/50">Joined</span>
          <span className="font-mono sm:col-span-2">{when(user.created_at)}</span>
          <span className="text-white/50">Last session</span>
          <span className="font-mono sm:col-span-2">{when(user.last)}</span>
        </div>
      </div>
      {KINDS.filter((k) => user.byKind[k]).map((k) => (
        <KindHistory key={`${user.id}-${k}`} kind={k} userId={user.id} count={user.byKind[k]!} />
      ))}
      {user.total === 0 && <p className="panel text-sm text-white/40">No sessions yet.</p>}
    </div>
  );
}

function KindHistory({ kind, userId, count }: { kind: SessionKind; userId: string; count: number }) {
  const { sessions, error } = useHistory(kind, userId);
  return (
    <section className="panel space-y-2">
      <h2 className="flex items-center gap-2 font-semibold">
        {KIND_LABEL[kind]} <span className="text-sm font-normal text-white/40">{count}</span>
      </h2>
      {error ? (
        <p className="text-sm text-rose-300">{error}</p>
      ) : sessions === null ? (
        <p className="text-sm text-white/40">Loading…</p>
      ) : (
        <HistoryTable kind={kind} sessions={sessions} />
      )}
    </section>
  );
}
