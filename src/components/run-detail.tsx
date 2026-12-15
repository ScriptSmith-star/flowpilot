"use client";

import { AlertTriangle, ArrowUpRight, Ban, ClipboardCopy, FastForward, Pencil, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { StepPipeline } from "@/components/pipeline";
import { RunDialog } from "@/components/run-dialog";
import { JsonView, OutputView } from "@/components/json-view";
import { STEP_TYPE_META, StatusBadge, TRIGGER_LABEL, TimeAgo, WorkflowIcon, formatDateTime, formatDuration } from "@/components/status";
import { Panel } from "@/components/ui-bits";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ClientApiError, fetcher, send } from "@/lib/client";
import { cn } from "@/lib/utils";
import type { InputField, StepDef } from "@/lib/validation/workflow";

interface StepRunDto {
  id: string;
  stepId: string;
  name: string;
  type: string;
  position: number;
  status: string;
  attempt: number;
  maxAttempts: number;
  input: unknown;
  output: unknown;
  error: { message: string; code: string; stack?: string } | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  logs: { ts: string; level: string; message: string; attempt?: number }[];
  reused: boolean;
}
interface RunDto {
  id: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  workflowSnapshot: { name: string; icon?: string; inputs: InputField[]; steps: StepDef[] };
  status: string;
  input: Record<string, unknown>;
  output: unknown;
  error: string | null;
  trigger: string;
  rerunOfRunId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
}

const ACTIVE = ["queued", "running"];

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1 truncate text-sm font-medium">{children}</div>
    </div>
  );
}

const LOG_COLORS: Record<string, string> = { error: "text-red-600 dark:text-red-400", warn: "text-amber-600 dark:text-amber-400", info: "text-foreground" };

function StepDrawer({ step, onClose }: { step: StepRunDto | null; onClose: () => void }) {
  const Icon = step ? (STEP_TYPE_META[step.type] ?? STEP_TYPE_META.log).icon : null;
  return (
    <Sheet open={!!step} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        {step && (
          <div className="space-y-5 p-4 pt-12">
            <SheetHeader className="p-0">
              <SheetTitle className="flex items-center gap-2 text-lg">
                {Icon && <Icon className="size-5 text-muted-foreground" />}
                {step.name}
              </SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{step.stepId}</span>
                <StatusBadge status={step.status} reused={step.reused} />
              </SheetDescription>
            </SheetHeader>

            <div className="grid grid-cols-2 gap-4 rounded-xl border p-3 sm:grid-cols-3">
              <Stat label="Type">{(STEP_TYPE_META[step.type] ?? { label: step.type }).label}</Stat>
              <Stat label="Attempts">
                {Math.max(step.attempt, 0)} / {step.maxAttempts}
              </Stat>
              <Stat label="Duration">{formatDuration(step.durationMs)}</Stat>
              <Stat label="Started">{formatDateTime(step.startedAt)}</Stat>
              <Stat label="Finished">{formatDateTime(step.finishedAt)}</Stat>
              {step.reused && <Stat label="Source">Reused from original run</Stat>}
            </div>

            {step.error && (
              <section>
                <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-red-600">
                  <AlertTriangle className="size-4" /> Error <span className="font-mono text-xs font-normal">{step.error.code}</span>
                </h3>
                <p className="rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-sm break-words">{step.error.message}</p>
                {step.error.stack && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-muted-foreground">Stack trace</summary>
                    <pre className="mt-1 max-h-60 overflow-auto rounded-xl bg-muted/50 p-3 text-[11px] whitespace-pre-wrap">{step.error.stack}</pre>
                  </details>
                )}
              </section>
            )}

            <section>
              <h3 className="mb-1.5 text-sm font-semibold">Resolved input</h3>
              <JsonView value={step.input ?? null} />
            </section>
            <section>
              <h3 className="mb-1.5 text-sm font-semibold">Output</h3>
              <JsonView value={step.output ?? null} />
            </section>
            <section>
              <h3 className="mb-1.5 text-sm font-semibold">Attempt log</h3>
              {step.logs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No log lines for this step.</p>
              ) : (
                <ol className="space-y-1 rounded-xl border bg-muted/30 p-3 font-mono text-xs">
                  {step.logs.map((l, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="shrink-0 text-muted-foreground">{new Date(l.ts).toLocaleTimeString("en-US", { hour12: false })}</span>
                      <span className={cn("break-all", LOG_COLORS[l.level])}>{l.message}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function RunDetail({ runId }: { runId: string }) {
  const router = useRouter();
  const { data, error, mutate } = useSWR<{ run: RunDto; stepRuns: StepRunDto[] }>(`/api/runs/${runId}`, fetcher, {
    refreshInterval: (d) => (!d || ACTIVE.includes(d.run.status) || d.stepRuns.some((s) => s.status === "running" || s.status === "retrying") ? 1000 : 0),
    revalidateOnFocus: true,
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "rerun" | "resume">(null);
  const [busy, setBusy] = useState<string | null>(null);
  const live = !!data && ACTIVE.includes(data.run.status);
  const now = useNow(live);

  if (error instanceof ClientApiError && error.code === "RUN_NOT_FOUND") {
    return (
      <Panel className="py-16 text-center">
        <p className="font-medium">Run not found</p>
        <p className="mt-1 text-sm text-muted-foreground">No run with id “{runId}” exists.</p>
        <Link href="/runs" className={cn(buttonVariants({ variant: "outline" }), "mt-4")}>
          Back to runs
        </Link>
      </Panel>
    );
  }
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  const { run, stepRuns } = data;
  const snap = run.workflowSnapshot;
  const failedStep = stepRuns.find((s) => s.status === "failed" && !s.reused);
  const canResume = (run.status === "failed" || run.status === "partial") && !!failedStep;
  const duration = run.durationMs ?? (run.startedAt ? Math.max(0, now - new Date(run.startedAt).getTime()) : null);
  const selectedStep = stepRuns.find((s) => s.stepId === selected) ?? null;

  async function act(key: string, url: string, ok: string, navigate = true) {
    setBusy(key);
    try {
      const res = await send<{ runId?: string }>(url, "POST", {});
      toast.success(ok);
      if (navigate && res.runId) router.push(`/runs/${res.runId}`);
      else mutate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <WorkflowIcon name={snap.icon} />
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight">
              <span className="font-mono text-xl">{run.id}</span>
              <StatusBadge status={run.status} className="text-sm" />
            </h1>
            <p className="text-sm text-muted-foreground">
              <Link href={`/workflows/${run.workflowId}`} className="text-primary hover:underline">
                {run.workflowName}
              </Link>{" "}
              · version {run.workflowVersion}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {live && (
            <Button variant="destructive" disabled={busy === "cancel"} onClick={() => act("cancel", `/api/runs/${run.id}/cancel`, "Cancelling run…", false)}>
              <Ban /> Cancel
            </Button>
          )}
          {canResume && (
            <>
              <Button disabled={busy === "resume"} className="bg-accent-gradient text-white hover:opacity-90" onClick={() => act("resume", `/api/runs/${run.id}/resume`, "Resuming from the failed step")} title="Reuses outputs of the steps before the failed one">
                <FastForward /> Resume from failed step
              </Button>
              <Button variant="outline" onClick={() => setDialog("resume")}>
                Resume with new input
              </Button>
            </>
          )}
          <Button variant="outline" disabled={busy === "rerun"} onClick={() => act("rerun", `/api/runs/${run.id}/rerun`, "Re-run started")}>
            <RotateCcw /> Run again
          </Button>
          <Button variant="outline" onClick={() => setDialog("rerun")}>
            <Pencil /> Edit input &amp; re-run
          </Button>
          <Button
            variant="ghost"
            onClick={async () => {
              await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
              toast.success("Run copied as JSON");
            }}
          >
            <ClipboardCopy /> Copy as JSON
          </Button>
        </div>
      </div>

      <Panel className="mb-6 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Status">
          <StatusBadge status={run.status} />
        </Stat>
        <Stat label="Duration">
          <span className="tabular-nums">{formatDuration(duration)}</span>
          {live && <span className="ml-1.5 text-xs text-blue-600">live</span>}
        </Stat>
        <Stat label="Trigger">{TRIGGER_LABEL[run.trigger] ?? run.trigger}</Stat>
        <Stat label="Started">
          <TimeAgo date={run.startedAt ?? run.createdAt} />
        </Stat>
        <Stat label={run.rerunOfRunId ? (run.trigger === "resume" ? "Resumed from" : "Re-run of") : "Original run"}>
          {run.rerunOfRunId ? (
            <Link href={`/runs/${run.rerunOfRunId}`} className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
              {run.rerunOfRunId} <ArrowUpRight className="size-3" />
            </Link>
          ) : (
            "—"
          )}
        </Stat>
      </Panel>

      {run.error && run.status !== "success" && (
        <div role="alert" className={cn("mb-6 flex items-start gap-2.5 rounded-2xl border p-4 text-sm", run.status === "failed" ? "border-red-500/30 bg-red-500/5" : "border-orange-500/30 bg-orange-500/5")}>
          <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", run.status === "failed" ? "text-red-600" : "text-orange-600")} />
          <p className="break-words">{run.error}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <h2 className="mb-3 font-semibold">Step timeline</h2>
          <StepPipeline
            steps={snap.steps.map((s) => ({ id: s.id, name: s.name, type: s.type, retry: s.retry, onError: s.onError, timeoutMs: s.timeoutMs }))}
            runs={stepRuns}
            selectedId={selected}
            onSelect={setSelected}
          />
        </div>
        <div className="space-y-6 lg:col-span-2">
          <Panel>
            <h2 className="mb-3 font-semibold">Final output</h2>
            {run.output !== null && run.output !== undefined ? <OutputView value={run.output} /> : <p className="text-sm text-muted-foreground">{live ? "Waiting for the run to finish…" : "No output — the run did not complete successfully."}</p>}
          </Panel>
          <Panel>
            <h2 className="mb-3 font-semibold">Run input</h2>
            <JsonView value={run.input} />
          </Panel>
        </div>
      </div>

      <StepDrawer step={selectedStep} onClose={() => setSelected(null)} />

      <RunDialog
        open={dialog === "rerun"}
        onOpenChange={(o) => !o && setDialog(null)}
        endpoint={`/api/runs/${run.id}/rerun`}
        inputs={snap.inputs}
        initial={run.input}
        title="Edit input & re-run"
        description="Starts a new run (linked to this one) using the workflow snapshot from this run."
        submitLabel="Re-run"
      />
      <RunDialog
        open={dialog === "resume"}
        onOpenChange={(o) => !o && setDialog(null)}
        endpoint={`/api/runs/${run.id}/resume`}
        inputs={snap.inputs}
        initial={run.input}
        title="Resume with new input"
        description={failedStep ? `Steps before “${failedStep.name}” are reused; execution restarts there.` : undefined}
        notice="Reused steps keep their previous outputs. The new input only affects steps that run again."
        submitLabel="Resume run"
      />
    </div>
  );
}
