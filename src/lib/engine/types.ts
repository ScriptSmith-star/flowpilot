import type { StepDef, WorkflowBody } from "@/lib/validation/workflow";
import type { ErrorInfo } from "./errors";

export type RunStatus = "queued" | "running" | "success" | "failed" | "partial" | "cancelled";
export type StepStatus = "pending" | "running" | "retrying" | "success" | "failed" | "skipped";
export type RunTrigger = "manual" | "rerun" | "resume";

export interface StepLog {
  ts: string;
  level: "info" | "warn" | "error";
  message: string;
  attempt?: number;
}

/** Workflow as executed by the engine (also what is stored as snapshot on each run). */
export interface EngineWorkflow extends WorkflowBody {
  name: string;
  description?: string;
  icon?: string;
}

export interface RunContext {
  input: Record<string, unknown>;
  steps: Record<string, { output: unknown; status: string }>;
  run: { id: string; startedAt: string };
}

export interface StepRunRecord {
  id: string;
  runId: string;
  stepId: string;
  name: string;
  type: string;
  position: number;
  status: StepStatus;
  attempt: number;
  maxAttempts: number;
  input: unknown;
  output: unknown;
  error: ErrorInfo | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  durationMs: number | null;
  logs: StepLog[];
  reused: boolean;
}

export type StepRunPatch = Partial<Omit<StepRunRecord, "id" | "runId" | "stepId" | "position" | "name" | "type">>;

export interface RunPatch {
  status?: RunStatus;
  output?: unknown;
  error?: string | null;
  startedAt?: Date;
  finishedAt?: Date;
  durationMs?: number;
}

/** Persistence port. The Postgres implementation lives in lib/db; tests use MemoryStore. */
export interface EngineStore {
  updateRun(runId: string, patch: RunPatch): Promise<void>;
  updateStepRun(runId: string, stepId: string, patch: StepRunPatch): Promise<void>;
}

export type LookupFn = (hostname: string) => Promise<{ address: string; family: number }[]>;

export interface EngineServices {
  addOutbox(msg: { runId: string; to: string; subject: string; body: string }): Promise<{ id: string }>;
  tenantId?: string;
  fetchImpl?: typeof fetch;
  lookup?: LookupFn;
}

export type ReusedStep = Pick<
  StepRunRecord,
  "status" | "attempt" | "maxAttempts" | "input" | "output" | "error" | "startedAt" | "finishedAt" | "durationMs" | "logs"
>;

export type { StepDef };
