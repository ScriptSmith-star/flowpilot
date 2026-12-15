"use client";

import { ArrowUpRight, BookOpen, CheckCircle2, Circle, X } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const subscribeToOnboarding = (callback: () => void) => {
  window.addEventListener("storage", callback);
  window.addEventListener("flowpilot:onboarding-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("flowpilot:onboarding-change", callback);
  };
};
const onboardingDismissed = () => localStorage.getItem("flowpilot:onboarding") === "dismissed";

export function OnboardingBanner({ ranWorkflow, builtWorkflow }: { ranWorkflow: boolean; builtWorkflow: boolean }) {
  const hidden = useSyncExternalStore(subscribeToOnboarding, onboardingDismissed, () => false);
  if (hidden) return null;
  const items = [
    { done: ranWorkflow, label: "Run a workflow", hint: "Try “Daily Currency Report” or “New Lead Processing”.", href: "/workflows" },
    { done: null, label: "Practice failure + resume", hint: "Run “Resilient API Demo” with fails-hard, then resume.", href: "/workflows/wf_resilient_demo" },
    { done: builtWorkflow, label: "Build your own workflow", hint: "Paste JSON or use the form builder.", href: "/workflows/new" },
    { done: null, label: "Read the guide", hint: "Step types, expressions, error handling.", href: "/docs" },
  ];
  return (
    <section aria-label="Getting started" className="relative mb-6 overflow-hidden rounded-2xl border bg-card p-5 shadow-sm">
      <div className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-accent-gradient opacity-10 blur-2xl" />
      <button
        type="button"
        aria-label="Dismiss getting started checklist"
        onClick={() => {
          localStorage.setItem("flowpilot:onboarding", "dismissed");
          window.dispatchEvent(new Event("flowpilot:onboarding-change"));
        }}
        className="absolute top-3 right-3 rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
      >
        <X className="size-4" />
      </button>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Welcome to FlowPilot 👋</h2>
          <p className="text-sm text-muted-foreground">Try a workflow, build your own, or jump into the recovery guide.</p>
        </div>
        <Link href="/docs" className={cn(buttonVariants({ variant: "outline" }), "mr-8")}>
          <BookOpen /> Open the guide
        </Link>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((it) => (
          <li key={it.label}>
            <Link href={it.href} className="flex h-full gap-2.5 rounded-xl border bg-background/60 p-3 transition-colors hover:border-primary/40">
              {it.done === null ? <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : it.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
              <span>
                <span className="block text-sm font-medium">{it.label}</span>
                <span className="block text-xs text-muted-foreground">{it.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
