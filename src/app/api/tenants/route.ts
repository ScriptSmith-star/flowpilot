import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { memberships, tenants } from "@/db/schema";
import { ApiError, readJson, route } from "@/lib/api";
import { assertTenantAdmin, requireRequestSession } from "@/lib/auth";
import { newId } from "@/lib/ids";

export const dynamic = "force-dynamic";
const createSchema = z.object({ name: z.string().trim().min(2).max(100) });

export const GET = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  const rows = await db.select({ tenantId: tenants.id, name: tenants.name, role: memberships.role })
    .from(memberships).innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(eq(memberships.userId, session.userId)).orderBy(tenants.createdAt);
  return Response.json({ tenants: rows.map((row) => ({ ...row, active: row.tenantId === session.tenantId })) });
});

export const POST = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  assertTenantAdmin(session);
  const { name } = createSchema.parse(await readJson(req));
  const tenantId = newId("tenant");
  await db.transaction(async (tx) => {
    await tx.insert(tenants).values({ id: tenantId, name });
    await tx.insert(memberships).values({ userId: session.userId, tenantId, role: "admin" });
  });
  return Response.json({ tenant: { tenantId, name, role: "admin" } }, { status: 201 });
});
