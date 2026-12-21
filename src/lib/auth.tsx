"use client";

import type { User } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState } from "react";
import { migrateLocalData } from "./migrate";
import { loadSettings } from "./persist";
import { supabase } from "./supabase";

export interface Profile {
  id: string;
  email: string | null;
  name: string | null;
  avatar_url: string | null;
  is_admin: boolean;
}

export interface AuthState {
  status: "loading" | "signedOut" | "ready";
  user: User | null;
  profile: Profile | null;
  /** Set after an account was signed out because it is not on the invite list. */
  denied: boolean;
}

const AuthContext = createContext<AuthState>({ status: "loading", user: null, profile: null, denied: false });

/** Remembers, for this tab, that the last sign-in was refused, so the sign-in page can say why. */
export const DENIED_KEY = "cct-denied";

/**
 * Checks the saved session with the server: the account must still exist and
 * be on the invite list. A missing is_allowed function (schema not updated
 * yet) counts as allowed; the database policies enforce the list anyway.
 */
async function verify(): Promise<"ok" | "gone" | "denied"> {
  const db = supabase();
  const { data, error } = await db.auth.getUser();
  // Only a clear "no such user / bad token" answer signs out; a network blip doesn't.
  if (error && [401, 403, 404].includes(error.status ?? 0)) return "gone";
  if (!error && !data.user) return "gone";
  const allowed = await db.rpc("is_allowed");
  if (!allowed.error && allowed.data === false) return "denied";
  return "ok";
}

export function useAuth() {
  return useContext(AuthContext);
}

/** Loads the user's profile and settings, moving this browser's old local data over first. */
async function loadUser(user: User): Promise<Profile | null> {
  const db = supabase();
  const existing = await db.from("settings").select("key,value");
  const rows = existing.data ?? [];
  if (existing.error) console.warn("Could not load settings:", existing.error.message);
  else {
    const moved = await migrateLocalData(user.id, new Set(rows.map((r) => r.key as string)));
    rows.push(...moved);
  }
  loadSettings(user.id, rows as { key: string; value: unknown }[]);
  const { data: profile, error } = await db.from("profiles").select("id,email,name,avatar_url,is_admin").eq("id", user.id).maybeSingle();
  if (error) console.warn("Could not load profile:", error.message);
  return (profile as Profile | null) ?? null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading", user: null, profile: null, denied: false });

  useEffect(() => {
    let live = true;
    let current: string | null = null;
    const db = supabase();

    const denied = () => sessionStorage.getItem(DENIED_KEY) === "1";

    const apply = async (user: User | null) => {
      if (!user) {
        current = null;
        loadSettings(null, []);
        if (live) setState({ status: "signedOut", user: null, profile: null, denied: denied() });
        return;
      }
      if (current === user.id) {
        if (live) setState((s) => (s.user ? { ...s, user } : s));
        return;
      }
      current = user.id;
      setState({ status: "loading", user: null, profile: null, denied: false });
      const check = await verify();
      if (check !== "ok") {
        // Deleted or uninvited account: drop the saved session instead of trusting it.
        if (check === "denied") sessionStorage.setItem(DENIED_KEY, "1");
        current = null;
        await db.auth.signOut({ scope: "local" });
        return;
      }
      sessionStorage.removeItem(DENIED_KEY);
      const profile = await loadUser(user);
      if (live && current === user.id) setState({ status: "ready", user, profile, denied: false });
    };

    // Supabase warns against awaiting its calls inside this callback, so defer.
    const { data: sub } = db.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => void apply(session?.user ?? null), 0);
    });
    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}
