import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { resumeRun } from "@/lib/engine/service";
import { requireRequestSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ input: z.record(z.string(), z.unknown()).optional() });

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await requireRequestSession(req);
  const { id } = await params;
  const { input } = bodySchema.parse(await readJson(req));
  const runId = await resumeRun(id, session.tenantId, input);
  return Response.json({ runId }, { status: 202 });
});
