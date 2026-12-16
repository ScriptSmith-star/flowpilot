import { readJson, route } from "@/lib/api";
import { createWorkflow, listWorkflows } from "@/lib/db/queries";
import { workflowDefinitionSchema } from "@/lib/validation/workflow";
import { validateReferences } from "@/lib/validation/references";
import { assertTenantAdmin, requireRequestSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  return Response.json({ workflows: await listWorkflows(session.tenantId) });
});

const createSchema = workflowDefinitionSchema;

export const POST = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  assertTenantAdmin(session);
  const body = createSchema.parse(await readJson(req));
  const warnings = validateReferences(body);
  const row = await createWorkflow(body, session.tenantId);
  return Response.json({ workflow: row, warnings }, { status: 201 });
});
