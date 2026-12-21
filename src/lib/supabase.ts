"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Both values are public (they ship to every browser). Row level security in
// supabase/schema.sql is what protects the data. Override with env vars if the
// project ever moves.
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://pkxyftgjrcfznsfaxghw.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_KK-nYKbJJEaLpuZtvUkFxA_F6r5vJ2S";

let client: SupabaseClient | null = null;

/** The browser's Supabase client (one per tab). */
export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(URL, KEY, {
      auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return client;
}

/** A same-site path to go back to after signing in, or "/". */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
