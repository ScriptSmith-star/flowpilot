import { ApiError, readJson, route } from "@/lib/api";
import { deleteWorkflow, getWorkflow, updateWorkflow } from "@/lib/db/queries";
import { workflowDefinitionSchema } from "@/lib/validation/workflow";
import { validateReferences } from "@/lib/validation/references";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  const wf = await getWorkflow(id);
  if (!wf) throw new ApiError(404, "WORKFLOW_NOT_FOUND", `Workflow ${id} not found`);
  return Response.json({ workflow: wf });
});

export const PUT = route(async (req: Request, { params }: Ctx) => {
  const { id } = await params;
  const body = workflowDefinitionSchema.parse(await readJson(req));
  const row = await updateWorkflow(id, body);
  if (!row) throw new ApiError(404, "WORKFLOW_NOT_FOUND", `Workflow ${id} not found`);
  return Response.json({ workflow: row, warnings: validateReferences(body) });
});

export const DELETE = route(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  if (!(await deleteWorkflow(id))) throw new ApiError(404, "WORKFLOW_NOT_FOUND", `Workflow ${id} not found`);
  return Response.json({ ok: true });
});
