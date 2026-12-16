import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { memberships, tenants } from "@/db/schema";
import { ApiError, readJson, route } from "@/lib/api";
import { createSession, deleteRequestSession, requireRequestSession, setCsrfCookie, setSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";
const schema = z.object({ tenantId: z.string().min(1).max(128) });

export const POST = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  const { tenantId } = schema.parse(await readJson(req));
  const [membership] = await db.select({ tenantId: tenants.id })
    .from(memberships).innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(and(eq(memberships.userId, session.userId), eq(memberships.tenantId, tenantId))).limit(1);
  if (!membership) throw new ApiError(403, "TENANT_ACCESS_DENIED", "You are not a member of that workspace");
  const { token, csrfToken } = await createSession(session.userId, tenantId);
  await deleteRequestSession(req);
  const response = setSessionCookie(Response.json({ ok: true, tenantId }), token);
  return setCsrfCookie(response, csrfToken);
});
