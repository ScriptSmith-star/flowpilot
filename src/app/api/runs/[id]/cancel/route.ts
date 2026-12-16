import { route } from "@/lib/api";
import { cancelRun } from "@/lib/engine/service";
import { requireRequestSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await requireRequestSession(req);
  const { id } = await params;
  await cancelRun(id, session.tenantId);
  return Response.json({ ok: true });
});
