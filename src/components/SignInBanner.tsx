"use client";

import { LogIn } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";

/** On the home page: asks signed-out visitors to sign in before training. */
export function SignInBanner() {
  const { status } = useAuth();
  if (status !== "signedOut") return null;
  return (
    <div className="panel flex flex-wrap items-center gap-3">
      <p className="flex-1 text-sm text-white/70">Sign in to train. Your settings and every session you play are saved to your account.</p>
      <Link href="/login" className="btn-primary">
        <LogIn className="size-4" /> Sign in
      </Link>
    </div>
  );
}
