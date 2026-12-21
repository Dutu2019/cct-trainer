"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/AuthGate";
import { DENIED_KEY, useAuth } from "@/lib/auth";
import { safeNext, supabase } from "@/lib/supabase";

/** Google sends the user back here; the Supabase client finishes the sign-in on load. */
export function Callback() {
  const router = useRouter();
  const { status } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const err = params.get("error_description") ?? hash.get("error_description");
    if (err) {
      // A refused sign-up (not invited) lands here. Drop any older saved
      // session too, so the app doesn't carry on as someone else.
      void supabase().auth.signOut({ scope: "local" });
      const invite = /database error saving new user|not invited/i.test(err);
      if (invite) sessionStorage.setItem(DENIED_KEY, "1");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the URL
      setError(invite ? "This Google account isn't invited yet. Ask the admin to add your email." : err);
      return;
    }
    if (status === "ready") router.replace(safeNext(params.get("next")));
    else if (status === "signedOut")
      setError(sessionStorage.getItem(DENIED_KEY) === "1" ? "This Google account isn't invited yet. Ask the admin to add your email." : "Sign-in did not finish. Please try again.");
  }, [status, router]);

  if (!error) return <Spinner />;
  return (
    <div className="flex flex-col items-center gap-3 py-24 text-center">
      <p className="text-rose-300">{error}</p>
      <Link href="/login" className="btn-primary">
        Try again
      </Link>
    </div>
  );
}
