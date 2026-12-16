import { route } from "@/lib/api";
import { requireRequestSession } from "@/lib/auth";
import { listRuns } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

function date(v: string | null, endOfDay = false): Date | undefined {
  if (!v) return undefined;
  const d = new Date(endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T23:59:59.999` : v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export const GET = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  const sp = new URL(req.url).searchParams;
  const result = await listRuns({
    status: sp.get("status") || undefined,
    workflowId: sp.get("workflowId") || undefined,
    q: sp.get("q") || undefined,
    from: date(sp.get("from")),
    to: date(sp.get("to"), true),
    page: Number(sp.get("page") ?? 1) || 1,
    pageSize: Number(sp.get("pageSize") ?? 15) || 15,
  }, session.tenantId);
  return Response.json(result);
});
