"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { csrfFetch } from "@/lib/client";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [csrfReady, setCsrfReady] = useState(false);
  useEffect(() => {
    let active = true;
    csrfFetch("/api/auth/csrf", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("Unable to initialize sign-in security");
      await response.json();
      if (active) setCsrfReady(true);
    }).catch(() => { if (active) setError("Unable to initialize sign-in security. Reload the page."); });
    return () => { active = false; };
  }, []);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await csrfFetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        setError(payload?.error?.message ?? "Unable to sign in");
        return;
      }
      const target = params.get("next");
      router.replace(target?.startsWith("/") && !target.startsWith("//") ? target : "/");
      router.refresh();
    } catch {
      setError("Unable to reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }
  return <form onSubmit={submit} className="space-y-4">
    <label className="block space-y-1 text-sm font-medium">Email<input name="email" type="email" autoComplete="username" required maxLength={254} className="mt-1 w-full rounded-lg border bg-background px-3 py-2" /></label>
    <label className="block space-y-1 text-sm font-medium">Password<input name="password" type="password" autoComplete="current-password" required maxLength={128} className="mt-1 w-full rounded-lg border bg-background px-3 py-2" /></label>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button className="w-full" disabled={pending || !csrfReady}>{pending ? "Signing in…" : csrfReady ? "Sign in" : "Preparing secure sign-in…"}</Button>
  </form>;
}
