import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getCurrentSession()) redirect("/");
  return <main className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-12">
    <section className="w-full rounded-2xl border bg-card p-8 shadow-sm">
      <p className="text-sm font-semibold text-primary">FlowPilot</p>
      <h1 className="mt-2 text-2xl font-semibold">Sign in to your workspace</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">Use your administrator-provisioned account to continue.</p>
      <Suspense><LoginForm /></Suspense>
    </section>
  </main>;
}
