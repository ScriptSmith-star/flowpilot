"use client";

import * as Icons from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDateTime, formatDuration, timeAgo } from "@/lib/format";

export { formatDateTime, formatDuration, timeAgo };

interface StatusStyle {
  label: string;
  badge: string;
  dot: string;
  ring: string;
}

const STYLES: Record<string, StatusStyle> = {
  success: { label: "Success", badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 ring-emerald-500/20", dot: "bg-emerald-500", ring: "border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  running: { label: "Running", badge: "bg-blue-500/10 text-blue-700 dark:text-blue-400 ring-blue-500/20", dot: "bg-blue-500 animate-pulse", ring: "border-blue-500/60 bg-blue-500/10 text-blue-600 dark:text-blue-400" },
  retrying: { label: "Retrying", badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400 ring-amber-500/20", dot: "bg-amber-500 animate-pulse", ring: "border-amber-500/60 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  failed: { label: "Failed", badge: "bg-red-500/10 text-red-700 dark:text-red-400 ring-red-500/20", dot: "bg-red-500", ring: "border-red-500/50 bg-red-500/10 text-red-600 dark:text-red-400" },
  skipped: { label: "Skipped", badge: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 ring-zinc-500/20", dot: "bg-zinc-400", ring: "border-zinc-400/40 bg-zinc-500/10 text-zinc-500" },
  partial: { label: "Partial", badge: "bg-orange-500/10 text-orange-700 dark:text-orange-400 ring-orange-500/20", dot: "bg-orange-500", ring: "border-orange-500/50 bg-orange-500/10 text-orange-600" },
  queued: { label: "Queued", badge: "bg-slate-500/10 text-slate-600 dark:text-slate-300 ring-slate-500/20", dot: "bg-slate-400 animate-pulse", ring: "border-slate-400/40 bg-slate-500/10 text-slate-500" },
  pending: { label: "Pending", badge: "bg-slate-500/10 text-slate-600 dark:text-slate-300 ring-slate-500/20", dot: "bg-slate-300", ring: "border-border bg-muted text-muted-foreground" },
  cancelled: { label: "Cancelled", badge: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 ring-zinc-500/20", dot: "bg-zinc-500", ring: "border-zinc-500/40 bg-zinc-500/10 text-zinc-500" },
};

export const STATUS_COLORS: Record<string, string> = {
  success: "#10b981",
  partial: "#f97316",
  failed: "#ef4444",
  running: "#3b82f6",
  queued: "#94a3b8",
  cancelled: "#71717a",
};

export function StatusBadge({ status, reused, className }: { status: string; reused?: boolean; className?: string }) {
  const s = STYLES[status] ?? STYLES.pending;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", s.badge, className)}>
      <span className={cn("size-1.5 rounded-full", s.dot)} aria-hidden />
      {s.label}
      {reused ? <span className="opacity-70">(reused)</span> : null}
    </span>
  );
}

export function StepStatusIcon({ status, className }: { status: string; className?: string }) {
  const s = STYLES[status] ?? STYLES.pending;
  const base = "size-4";
  let icon = <Icons.Circle className={base} />;
  if (status === "success") icon = <Icons.Check className={base} strokeWidth={3} />;
  else if (status === "running") icon = <Icons.Loader2 className={cn(base, "animate-spin")} />;
  else if (status === "retrying") icon = <Icons.RotateCw className={cn(base, "animate-spin")} />;
  else if (status === "failed") icon = <Icons.X className={base} strokeWidth={3} />;
  else if (status === "skipped") icon = <Icons.SkipForward className={base} />;
  return (
    <span
      role="img"
      aria-label={`Step ${status}`}
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-300",
        s.ring,
        status === "running" && "fp-running",
        status === "retrying" && "fp-retrying",
        className,
      )}
    >
      {icon}
    </span>
  );
}

export function TimeAgo({ date }: { date: string | Date | null | undefined }) {
  return (
    <time suppressHydrationWarning dateTime={date ? new Date(date).toISOString() : undefined} title={formatDateTime(date)}>
      {timeAgo(date)}
    </time>
  );
}

const WF_ICONS: Record<string, Icons.LucideIcon> = {
  workflow: Icons.Workflow,
  banknote: Icons.Banknote,
  "user-plus": Icons.UserPlus,
  "shield-check": Icons.ShieldCheck,
  mail: Icons.Mail,
  database: Icons.Database,
  bell: Icons.Bell,
  "file-text": Icons.FileText,
  zap: Icons.Zap,
  globe: Icons.Globe,
  bot: Icons.Bot,
  "shopping-cart": Icons.ShoppingCart,
};

export function WorkflowIcon({ name, className }: { name?: string | null; className?: string }) {
  const Icon = WF_ICONS[name ?? ""] ?? Icons.Workflow;
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-gradient text-white shadow-sm", className)}>
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

export const STEP_TYPE_META: Record<string, { label: string; icon: Icons.LucideIcon }> = {
  http_request: { label: "HTTP request", icon: Icons.Globe },
  transform: { label: "Transform", icon: Icons.Shuffle },
  condition: { label: "Condition", icon: Icons.GitBranch },
  delay: { label: "Delay", icon: Icons.Timer },
  notify: { label: "Notify", icon: Icons.Bell },
  log: { label: "Log", icon: Icons.ScrollText },
};

export const TRIGGER_LABEL: Record<string, string> = { manual: "Manual", rerun: "Re-run", resume: "Resume" };
