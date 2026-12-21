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
}

const AuthContext = createContext<AuthState>({ status: "loading", user: null, profile: null });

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
  const [state, setState] = useState<AuthState>({ status: "loading", user: null, profile: null });

  useEffect(() => {
    let live = true;
    let current: string | null = null;
    const db = supabase();

    const apply = async (user: User | null) => {
      if (!user) {
        current = null;
        loadSettings(null, []);
        if (live) setState({ status: "signedOut", user: null, profile: null });
        return;
      }
      if (current === user.id) {
        if (live) setState((s) => (s.user ? { ...s, user } : s));
        return;
      }
      current = user.id;
      setState({ status: "loading", user: null, profile: null });
      const profile = await loadUser(user);
      if (live && current === user.id) setState({ status: "ready", user, profile });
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
