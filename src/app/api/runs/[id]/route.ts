import { ApiError, route } from "@/lib/api";
import { getRun, getStepRuns } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const run = await getRun(id);
  if (!run) throw new ApiError(404, "RUN_NOT_FOUND", `Run ${id} not found`);
  return Response.json({ run, stepRuns: await getStepRuns(id) });
});
