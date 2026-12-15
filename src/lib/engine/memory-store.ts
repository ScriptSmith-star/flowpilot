import type { EngineServices, EngineStore, EngineWorkflow, RunPatch, StepRunPatch } from "./types";

/** In-memory EngineStore — used by unit tests and handy for embedding the engine elsewhere. */
export class MemoryStore implements EngineStore {
  run: RunPatch = {};
  steps = new Map<string, StepRunPatch & { stepId: string }>();
  history: string[] = [];
  outbox: { id: string; runId: string; to: string; subject: string; body: string }[] = [];

  constructor(workflow?: EngineWorkflow) {
    workflow?.steps.forEach((s) => this.steps.set(s.id, { stepId: s.id, status: "pending" }));
  }
  async updateRun(_runId: string, patch: RunPatch) {
    this.run = { ...this.run, ...patch };
    if (patch.status) this.history.push(`run:${patch.status}`);
  }
  async updateStepRun(_runId: string, stepId: string, patch: StepRunPatch) {
    const cur = this.steps.get(stepId) ?? { stepId };
    this.steps.set(stepId, { ...cur, ...patch });
    if (patch.status) this.history.push(`${stepId}:${patch.status}`);
  }
  services(extra: Partial<EngineServices> = {}): EngineServices {
    return {
      addOutbox: async (m) => {
        const id = `msg_${this.outbox.length + 1}`;
        this.outbox.push({ id, ...m });
        return { id };
      },
      ...extra,
    };
  }
}
