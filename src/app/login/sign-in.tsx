"use client";

import { Loader2, Spade } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DENIED_KEY, useAuth } from "@/lib/auth";
import { safeNext, supabase } from "@/lib/supabase";

function nextParam() {
  return safeNext(new URLSearchParams(window.location.search).get("next"));
}

export function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

export function SignIn() {
  const router = useRouter();
  const { status, denied } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "ready") router.replace(nextParam());
  }, [status, router]);

  const google = async () => {
    setBusy(true);
    setError(null);
    sessionStorage.removeItem(DENIED_KEY);
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextParam())}`;
    const { error } = await supabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (error) {
      setError(error.message);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-6 py-16 text-center">
      <Spade className="size-12 fill-emerald-500 text-emerald-500" />
      <div>
        <h1 className="text-2xl font-bold">Sign in</h1>
        <p className="mt-1 text-sm text-white/60">Your settings and session history are saved to your account.</p>
      </div>
      <button
        type="button"
        onClick={google}
        disabled={busy || status === "loading"}
        className="flex w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 font-semibold text-zinc-900 hover:bg-white/90 disabled:opacity-60"
      >
        {busy ? <Loader2 className="size-5 animate-spin" /> : <GoogleIcon className="size-5" />}
        Continue with Google
      </button>
      {denied && !error && <p className="text-sm text-rose-300">This Google account isn&apos;t invited yet. Ask the admin to add your email.</p>}
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </div>
  );
}
