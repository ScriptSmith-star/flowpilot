import { z } from "zod";
import { ApiError, readJson, route } from "@/lib/api";
import { getWorkflow, rowToDefinition } from "@/lib/db/queries";
import { startRun } from "@/lib/engine/service";
import { requireRequestSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ input: z.record(z.string(), z.unknown()).optional() });

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await requireRequestSession(req);
  const { id } = await params;
  const { input } = bodySchema.parse(await readJson(req));
  const wf = await getWorkflow(id, session.tenantId);
  if (!wf) throw new ApiError(404, "WORKFLOW_NOT_FOUND", `Workflow ${id} not found`);
  const runId = await startRun({ workflow: rowToDefinition(wf), tenantId: session.tenantId, workflowId: wf.id, workflowVersion: wf.version, input: input ?? {}, trigger: "manual" });
  return Response.json({ runId }, { status: 202 });
});
