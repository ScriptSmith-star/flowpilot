import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { rerunRun } from "@/lib/engine/service";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ input: z.record(z.string(), z.unknown()).optional() });

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { input } = bodySchema.parse(await readJson(req));
  const runId = await rerunRun(id, input);
  return Response.json({ runId }, { status: 202 });
});
