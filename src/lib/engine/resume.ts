import type { ReusedStep, StepRunRecord } from "./types";

export interface ResumePlan {
  failedStepId: string;
  resumeIndex: number;
  reuse: Map<string, ReusedStep>;
}

/**
 * Decides where a resumed run restarts: at the first step that failed in the original run
 * (and was not itself reused). All earlier steps are reused as-is.
 */
export function planResume(stepRuns: StepRunRecord[]): ResumePlan | null {
  const sorted = [...stepRuns].sort((a, b) => a.position - b.position);
  const idx = sorted.findIndex((s) => s.status === "failed" && !s.reused);
  if (idx < 0) return null;
  const reuse = new Map<string, ReusedStep>();
  for (const s of sorted.slice(0, idx)) {
    reuse.set(s.stepId, {
      status: s.status,
      attempt: s.attempt,
      maxAttempts: s.maxAttempts,
      input: s.input,
      output: s.output,
      error: s.error,
      startedAt: s.startedAt,
      finishedAt: s.finishedAt,
      durationMs: s.durationMs,
      logs: s.logs,
    });
  }
  return { failedStepId: sorted[idx].stepId, resumeIndex: idx, reuse };
}
