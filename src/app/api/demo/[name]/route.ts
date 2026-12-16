import { route } from "@/lib/api";
import { requireRequestSession } from "@/lib/auth";
import { routeDemo } from "@/lib/demo/handlers";

export const dynamic = "force-dynamic";

export const GET = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  return routeDemo(req, session.tenantId);
});
export const POST = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  return routeDemo(req, session.tenantId);
});
