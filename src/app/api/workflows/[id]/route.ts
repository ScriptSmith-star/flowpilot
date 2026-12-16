import { ApiError, readJson, route } from "@/lib/api";
import { deleteWorkflow, getWorkflow, updateWorkflow } from "@/lib/db/queries";
import { workflowDefinitionSchema } from "@/lib/validation/workflow";
import { validateReferences } from "@/lib/validation/references";
import { assertTenantAdmin, requireRequestSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (req: Request, { params }: Ctx) => {
  const session = await requireRequestSession(req);
  const { id } = await params;
  const wf = await getWorkflow(id, session.tenantId);
  if (!wf) throw new ApiError(404, "WORKFLOW_NOT_FOUND", `Workflow ${id} not found`);
  return Response.json({ workflow: wf });
});

export const PUT = route(async (req: Request, { params }: Ctx) => {
  const session = await requireRequestSession(req);
  assertTenantAdmin(session);
  const { id } = await params;
  const body = workflowDefinitionSchema.parse(await readJson(req));
  const row = await updateWorkflow(id, body, session.tenantId);
  if (!row) throw new ApiError(404, "WORKFLOW_NOT_FOUND", `Workflow ${id} not found`);
  return Response.json({ workflow: row, warnings: validateReferences(body) });
});

export const DELETE = route(async (req: Request, { params }: Ctx) => {
  const session = await requireRequestSession(req);
  assertTenantAdmin(session);
  const { id } = await params;
  if (!(await deleteWorkflow(id, session.tenantId))) throw new ApiError(404, "WORKFLOW_NOT_FOUND", `Workflow ${id} not found`);
  return Response.json({ ok: true });
});
