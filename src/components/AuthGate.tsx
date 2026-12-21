"use client";

import { Loader2, ShieldAlert } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";

/** Pages anyone can open. Every other page needs a signed-in user. */
const PUBLIC = new Set(["/", "/login", "/auth/callback"]);

export function Spinner() {
  return (
    <div className="flex justify-center py-24 text-white/50">
      <Loader2 className="size-8 animate-spin" />
    </div>
  );
}

/** Shows the page only to signed-in users, sending everyone else to the sign-in screen. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { status, profile } = useAuth();
  const open = PUBLIC.has(path);

  useEffect(() => {
    if (!open && status === "signedOut") router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [open, status, path, router]);

  if (open) return children;
  if (status !== "ready") return <Spinner />;
  if (path.startsWith("/admin") && !profile?.is_admin) {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-white/60">
        <ShieldAlert className="size-10" />
        Admins only
      </div>
    );
  }
  return children;
}
