"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/AuthGate";
import { useAuth } from "@/lib/auth";
import { safeNext } from "@/lib/supabase";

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
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the URL
      setError(err);
      return;
    }
    if (status === "ready") router.replace(safeNext(params.get("next")));
    else if (status === "signedOut") setError("Sign-in did not finish. Please try again.");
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
