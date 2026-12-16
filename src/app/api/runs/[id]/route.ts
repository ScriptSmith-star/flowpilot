import { ApiError, route } from "@/lib/api";
import { getRun, getStepRuns } from "@/lib/db/queries";
import { requireRequestSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await requireRequestSession(req);
  const { id } = await params;
  const run = await getRun(id, session.tenantId);
  if (!run) throw new ApiError(404, "RUN_NOT_FOUND", `Run ${id} not found`);
  return Response.json({ run, stepRuns: await getStepRuns(id, session.tenantId) });
});
