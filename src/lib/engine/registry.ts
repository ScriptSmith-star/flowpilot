import type { z } from "zod";
import type { EngineServices, RunContext } from "./types";

export interface StepExecContext {
  runCtx: RunContext;
  signal: AbortSignal;
  step: { id: string; name: string };
  attempt: number;
  services: EngineServices;
  /** Append a line to this step's log (visible in the run detail drawer). */
  log: (message: string, level?: "info" | "warn" | "error") => void;
  /** Resolve {{ }} placeholders in any JSON value against the run context. */
  resolve: <T>(value: T) => Promise<T>;
  /** Evaluate a JSONata expression against the run context. */
  evaluate: (expression: string) => Promise<unknown>;
}

export interface StepResult {
  output: unknown;
  /** "skip_remaining" ends the run early (as a success) and skips later steps. */
  control?: "skip_remaining";
}

export interface StepDefinition<C = unknown> {
  type: string;
  label: string;
  description: string;
  configSchema: z.ZodType<C>;
  /** Turn the raw config into the resolved config (default: resolve every string as a template). */
  resolveConfig?: (ctx: StepExecContext, config: C) => Promise<unknown>;
  execute: (ctx: StepExecContext, config: C) => Promise<StepResult>;
}

const registry = new Map<string, StepDefinition<never>>();

export function registerStep<C>(def: StepDefinition<C>): void {
  registry.set(def.type, def as unknown as StepDefinition<never>);
}

export function getStepDefinition(type: string): StepDefinition<unknown> | undefined {
  return registry.get(type) as unknown as StepDefinition<unknown> | undefined;
}

export function listStepDefinitions(): StepDefinition<unknown>[] {
  return [...registry.values()] as unknown as StepDefinition<unknown>[];
}
