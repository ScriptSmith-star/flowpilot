import { route } from "@/lib/api";
import { clearCsrfCookie, clearSessionCookie, deleteRequestSession, requireRequestSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const POST = route(async (req: Request) => {
  await requireRequestSession(req);
  await deleteRequestSession(req);
  const response = clearSessionCookie(Response.json({ ok: true }));
  return clearCsrfCookie(response);
});
