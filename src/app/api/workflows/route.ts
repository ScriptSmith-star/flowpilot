import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { createWorkflow, listWorkflows } from "@/lib/db/queries";
import { workflowDefinitionSchema } from "@/lib/validation/workflow";
import { validateReferences } from "@/lib/validation/references";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  return Response.json({ workflows: await listWorkflows() });
});

const createSchema = workflowDefinitionSchema.and(z.object({ id: z.string().regex(/^[a-z0-9_-]+$/i).max(60).optional() }));

export const POST = route(async (req: Request) => {
  const body = createSchema.parse(await readJson(req));
  const warnings = validateReferences(body);
  const row = await createWorkflow(body, body.id);
  return Response.json({ workflow: row, warnings }, { status: 201 });
});
