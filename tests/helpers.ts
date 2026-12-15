import { workflowDefinitionSchema, type WorkflowDefinition } from "@/lib/validation/workflow";
import { executeRun, MemoryStore, type RunStatus } from "@/lib/engine";

export function wf(raw: unknown): WorkflowDefinition {
  return workflowDefinitionSchema.parse(raw);
}

export async function run(
  workflow: WorkflowDefinition,
  input: Record<string, unknown> = {},
  opts: { reuse?: Parameters<typeof executeRun>[0]["reuse"]; signal?: AbortSignal; fetchImpl?: typeof fetch; lookup?: () => Promise<{ address: string; family: number }[]>; runId?: string } = {},
) {
  const store = new MemoryStore(workflow);
  const sleeps: number[] = [];
  const status: RunStatus = await executeRun({
    store,
    runId: opts.runId ?? "run_test",
    workflow,
    input,
    reuse: opts.reuse,
    signal: opts.signal,
    services: store.services({ fetchImpl: opts.fetchImpl, lookup: opts.lookup }),
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  return { store, status, sleeps, step: (id: string) => store.steps.get(id)! };
}
