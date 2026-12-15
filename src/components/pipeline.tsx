"use client";

import { motion } from "framer-motion";
import { RotateCw, Shield, Timer, TriangleAlert } from "lucide-react";
import { STEP_TYPE_META, StepStatusIcon, formatDuration } from "@/components/status";
import { cn } from "@/lib/utils";

export interface PipeStep {
  id: string;
  name: string;
  type: string;
  retry?: { maxAttempts: number; backoffMs?: number; backoff?: string };
  onError?: string;
  timeoutMs?: number;
}
export interface PipeRun {
  stepId: string;
  status: string;
  attempt: number;
  maxAttempts: number;
  durationMs: number | null;
  reused: boolean;
  error?: { message: string } | null;
}

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground", className)}>{children}</span>;
}

export function StepPipeline({ steps, runs, selectedId, onSelect }: { steps: PipeStep[]; runs?: PipeRun[]; selectedId?: string | null; onSelect?: (id: string) => void }) {
  const byId = new Map((runs ?? []).map((r) => [r.stepId, r]));
  return (
    <ol className="relative space-y-0" aria-label="Workflow steps">
      {steps.map((s, i) => {
        const run = byId.get(s.id);
        const status = run?.status ?? "pending";
        const meta = STEP_TYPE_META[s.type] ?? STEP_TYPE_META.log;
        const Icon = meta.icon;
        const last = i === steps.length - 1;
        const active = status === "running" || status === "retrying";
        const inner = (
          <div
            className={cn(
              "flex-1 rounded-2xl border bg-card p-3.5 text-left shadow-xs transition-all duration-300",
              onSelect && "hover:border-primary/40 hover:shadow-sm",
              active && (status === "retrying" ? "border-amber-500/50 shadow-md" : "border-blue-500/50 shadow-md"),
              selectedId === s.id && "ring-2 ring-primary/40",
              status === "skipped" && "opacity-60",
            )}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Icon className="size-4 text-muted-foreground" aria-hidden />
              <span className="font-medium">{s.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{s.id}</span>
              {run && (
                <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                  {run.maxAttempts > 1 && run.status !== "pending" && run.status !== "skipped" && (
                    <span className={cn(status === "retrying" && "font-medium text-amber-600")}>
                      attempt {Math.max(run.attempt, 1)}/{run.maxAttempts}
                    </span>
                  )}
                  {run.durationMs !== null && <span>{formatDuration(run.durationMs)}</span>}
                </span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Chip>{meta.label}</Chip>
              {s.retry && s.retry.maxAttempts > 1 && (
                <Chip className="bg-amber-500/10 text-amber-700 dark:text-amber-400">
                  <RotateCw className="size-3" />
                  retry ×{s.retry.maxAttempts} {s.retry.backoff}
                </Chip>
              )}
              {s.onError && s.onError !== "stop" && (
                <Chip className="bg-orange-500/10 text-orange-700 dark:text-orange-400">
                  <Shield className="size-3" />
                  onError: {s.onError}
                </Chip>
              )}
              {s.timeoutMs && (
                <Chip>
                  <Timer className="size-3" />
                  {formatDuration(s.timeoutMs)} timeout
                </Chip>
              )}
              {run?.reused && <Chip className="bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">success (reused)</Chip>}
              {status === "failed" && s.onError === "fallback" && <Chip className="bg-orange-500/10 text-orange-700">fallback used</Chip>}
            </div>
            {run?.error && (status === "failed" || status === "retrying") && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                <span className="line-clamp-2 break-all">{run.error.message}</span>
              </p>
            )}
          </div>
        );
        return (
          <motion.li key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="relative flex gap-3 pb-3">
            {!last && <span aria-hidden className={cn("absolute top-9 bottom-0 left-[17px] w-0.5 transition-colors duration-500", status === "success" ? "bg-emerald-500/50" : "bg-border")} />}
            <StepStatusIcon status={status} />
            {onSelect ? (
              <button type="button" onClick={() => onSelect(s.id)} className="flex min-w-0 flex-1 rounded-2xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Open details for step ${s.name}`}>
                {inner}
              </button>
            ) : (
              <div className="flex min-w-0 flex-1">{inner}</div>
            )}
          </motion.li>
        );
      })}
    </ol>
  );
}
