import { route } from "@/lib/api";
import { listOutbox } from "@/lib/db/queries";
import { requireRequestSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  const sp = new URL(req.url).searchParams;
  return Response.json(await listOutbox(session.tenantId, Number(sp.get("page") ?? 1) || 1, Number(sp.get("pageSize") ?? 30) || 30));
});
