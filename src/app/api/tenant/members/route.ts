import { and, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { memberships, sessions, users } from "@/db/schema";
import { ApiError, readJson, route } from "@/lib/api";
import { assertTenantAdmin, hashPassword, requireRequestSession } from "@/lib/auth";
import { newId } from "@/lib/ids";

export const dynamic = "force-dynamic";
const createSchema = z.object({ email: z.string().email().max(254), password: z.string().min(12).max(128).optional(), role: z.enum(["admin", "user"]).default("user") });
const memberIdSchema = z.string().min(1).max(128);

export const GET = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  assertTenantAdmin(session);
  const membersInTenant = await db.select({ userId: users.id, email: users.email, role: memberships.role, joinedAt: memberships.createdAt, disabledAt: users.disabledAt })
    .from(memberships).innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.tenantId, session.tenantId)).orderBy(memberships.createdAt);
  return Response.json({ members: membersInTenant });
});

export const POST = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  assertTenantAdmin(session);
  const parsed = createSchema.parse(await readJson(req));
  const email = parsed.email.trim().toLowerCase();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing && parsed.password) throw new ApiError(400, "PASSWORD_NOT_ALLOWED", "Omit password when assigning an existing account to this workspace");
  if (!existing && !parsed.password) throw new ApiError(400, "PASSWORD_REQUIRED", "Set an initial password for a new account");

  const userId = existing?.id ?? newId("usr");
  try {
    await db.transaction(async (tx) => {
      if (!existing) {
        await tx.insert(users).values({ id: userId, email, passwordHash: await hashPassword(parsed.password!) });
      }
      await tx.insert(memberships).values({ userId, tenantId: session.tenantId, role: parsed.role });
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      throw new ApiError(409, "MEMBER_ALREADY_EXISTS", "That account already belongs to this workspace or was created concurrently");
    }
    throw error;
  }
  return Response.json({ member: { userId, email, role: parsed.role, existingAccount: Boolean(existing) } }, { status: 201 });
});

export const DELETE = route(async (req: Request) => {
  const session = await requireRequestSession(req);
  assertTenantAdmin(session);
  const userId = memberIdSchema.parse(new URL(req.url).searchParams.get("userId"));
  if (userId === session.userId) throw new ApiError(409, "CANNOT_REMOVE_SELF", "Ask another workspace administrator to remove your account");

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM tenants WHERE id = ${session.tenantId} FOR UPDATE`);
    const [member] = await tx.select({ role: memberships.role }).from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, session.tenantId))).limit(1);
    if (!member) throw new ApiError(404, "MEMBER_NOT_FOUND", "Workspace member not found");
    if (member.role === "admin") {
      const [admins] = await tx.select({ total: count() }).from(memberships)
        .where(and(eq(memberships.tenantId, session.tenantId), eq(memberships.role, "admin")));
      if (Number(admins.total) <= 1) throw new ApiError(409, "LAST_ADMIN", "A workspace must retain at least one administrator");
    }
    await tx.delete(sessions).where(and(eq(sessions.userId, userId), eq(sessions.tenantId, session.tenantId)));
    await tx.delete(memberships).where(and(eq(memberships.userId, userId), eq(memberships.tenantId, session.tenantId)));
  });
  return Response.json({ ok: true });
});
