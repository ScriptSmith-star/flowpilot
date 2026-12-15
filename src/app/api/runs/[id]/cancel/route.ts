import { route } from "@/lib/api";
import { cancelRun } from "@/lib/engine/service";

export const dynamic = "force-dynamic";

export const POST = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  await cancelRun(id);
  return Response.json({ ok: true });
});
