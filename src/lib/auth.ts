import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { memberships, sessions, tenants, users } from "@/db/schema";
import { ApiError } from "@/lib/api";
import { newId } from "@/lib/ids";

function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const CSRF_COOKIE_NAME = "flowpilot_csrf";
const HOST_CSRF_COOKIE_NAME = "__Host-flowpilot_csrf";
const PASSWORD_COST = 32_768;
const PASSWORD_BLOCK_SIZE = 8;
const PASSWORD_PARALLELIZATION = 1;
const PASSWORD_KEY_BYTES = 64;
const PASSWORD_MAXMEM = 64 * 1024 * 1024;
const BOOTSTRAP_TENANT_ID = "tenant_default";
const BOOTSTRAP_TENANT_NAME = "Default workspace";

export type TenantRole = "admin" | "user";
export interface AuthContext {
  userId: string;
  email: string;
  tenantId: string;
  role: TenantRole;
  csrfTokenHash?: string;
}

function secureCookies() {
  if (process.env.AUTH_COOKIE_SECURE === "true") return true;
  if (process.env.AUTH_COOKIE_SECURE === "false") return false;
  return process.env.NODE_ENV === "production";
}

export function sessionCookieName() {
  return secureCookies() ? "__Host-flowpilot_session" : "flowpilot_session";
}

function csrfCookieName() {
  return secureCookies() ? HOST_CSRF_COOKIE_NAME : CSRF_COOKIE_NAME;
}

function tokenDigest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12 || password.length > 128) {
    throw new ApiError(400, "WEAK_PASSWORD", "Password must be between 12 and 128 characters");
  }
  const salt = randomBytes(16);
  const derived = (await scrypt(password, salt, PASSWORD_KEY_BYTES, {
    N: PASSWORD_COST,
    r: PASSWORD_BLOCK_SIZE,
    p: PASSWORD_PARALLELIZATION,
    maxmem: PASSWORD_MAXMEM,
  })) as Buffer;
  return `scrypt$${PASSWORD_COST}$${PASSWORD_BLOCK_SIZE}$${PASSWORD_PARALLELIZATION}$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const [scheme, nRaw, rRaw, pRaw, saltRaw, keyRaw, extra] = encoded.split("$");
  if (scheme !== "scrypt" || !nRaw || !rRaw || !pRaw || !saltRaw || !keyRaw || extra !== undefined) return false;
  const N = Number(nRaw);
  const r = Number(rRaw);
  const p = Number(pRaw);
  if (N !== PASSWORD_COST || r !== PASSWORD_BLOCK_SIZE || p !== PASSWORD_PARALLELIZATION) return false;
  try {
    const salt = Buffer.from(saltRaw, "base64url");
    const expected = Buffer.from(keyRaw, "base64url");
    if (salt.length !== 16 || expected.length !== PASSWORD_KEY_BYTES) return false;
    const actual = (await scrypt(password, salt, expected.length, { N, r, p, maxmem: PASSWORD_MAXMEM })) as Buffer;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export async function ensureBootstrapAdmin(): Promise<void> {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD are required before the authenticated app can start");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("BOOTSTRAP_ADMIN_EMAIL must be a valid email address");
  }
  const passwordHash = await hashPassword(password);
  const bootstrapUserId = "usr_bootstrap_admin";
  await db.insert(tenants).values({ id: BOOTSTRAP_TENANT_ID, name: process.env.BOOTSTRAP_TENANT_NAME?.trim() || BOOTSTRAP_TENANT_NAME }).onConflictDoNothing();
  await db.insert(users).values({ id: bootstrapUserId, email, passwordHash }).onConflictDoNothing();
  const [user] = await db.select({ id: users.id, email: users.email, passwordHash: users.passwordHash })
    .from(users).where(eq(users.id, bootstrapUserId)).limit(1);
  if (!user || user.email !== email || !(await verifyPassword(password, user.passwordHash))) {
    throw new Error("Bootstrap admin identity already exists with different credentials; refusing to grant administrator access");
  }
  const [emailOwner] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (emailOwner?.id !== bootstrapUserId) throw new Error("Bootstrap admin email belongs to another account; refusing to grant administrator access");
  await db.insert(memberships).values({ userId: bootstrapUserId, tenantId: BOOTSTRAP_TENANT_ID, role: "admin" }).onConflictDoNothing();
}

export async function createSession(userId: string, tenantId: string): Promise<{ token: string; csrfToken: string }> {
  await db.delete(sessions).where(sql`expires_at <= now()`);
  const token = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    id: newId("sess"),
    tokenHash: tokenDigest(token),
    csrfTokenHash: tokenDigest(csrfToken),
    userId,
    tenantId,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });
  return { token, csrfToken };
}

export async function getSession(token: string | undefined): Promise<AuthContext | null> {
  if (!token || token.length > 128) return null;
  const [row] = await db
    .select({ userId: users.id, email: users.email, tenantId: memberships.tenantId, role: memberships.role, csrfTokenHash: sessions.csrfTokenHash })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(memberships, and(eq(memberships.userId, sessions.userId), eq(memberships.tenantId, sessions.tenantId)))
    .where(and(eq(sessions.tokenHash, tokenDigest(token)), gt(sessions.expiresAt, new Date()), isNull(users.disabledAt)))
    .limit(1);
  return row ? { ...row, role: row.role as TenantRole } : null;
}

export async function getCurrentSession(): Promise<AuthContext | null> {
  const jar = await cookies();
  return getSession(jar.get(sessionCookieName())?.value);
}

export async function requirePageSession(): Promise<AuthContext> {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  return session;
}

function requestCookie(request: Request, name: string): string | undefined {
  const pair = (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
}

function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if ((origin && origin !== new URL(request.url).origin) || (!origin && site !== "same-origin")) {
    throw new ApiError(403, "CSRF_BLOCKED", "Cross-origin state-changing requests are not allowed");
  }
}

function tokenMatchesHash(token: string | null | undefined, expectedHash: string | null | undefined): boolean {
  if (!token || token.length > 128 || !expectedHash) return false;
  const actual = Buffer.from(tokenDigest(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function assertPreAuthCsrf(request: Request) {
  assertSameOrigin(request);
  const header = request.headers.get("x-csrf-token");
  const cookie = requestCookie(request, csrfCookieName());
  if (!header || !cookie || header !== cookie) throw new ApiError(403, "CSRF_BLOCKED", "A valid CSRF token is required");
}

export function setCsrfCookie(response: Response, token: string) {
  const secure = secureCookies() ? "; Secure" : "";
  response.headers.append("set-cookie", `${csrfCookieName()}=${token}; Path=/; SameSite=Strict; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
  return response;
}

export function clearCsrfCookie(response: Response) {
  const secure = secureCookies() ? "; Secure" : "";
  response.headers.append("set-cookie", `${csrfCookieName()}=; Path=/; SameSite=Strict; Max-Age=0${secure}`);
  return response;
}

export async function getRequestSession(request: Request): Promise<AuthContext | null> {
  return getSession(requestCookie(request, sessionCookieName()));
}

export async function requireRequestSession(request: Request): Promise<AuthContext> {
  const changing = !["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase());
  if (changing) assertSameOrigin(request);
  const session = await getRequestSession(request);
  if (!session) throw new ApiError(401, "UNAUTHENTICATED", "Sign in to access this resource");
  if (changing) {
    const header = request.headers.get("x-csrf-token");
    const cookie = requestCookie(request, csrfCookieName());
    if (!tokenMatchesHash(header, session.csrfTokenHash) || !tokenMatchesHash(cookie, session.csrfTokenHash) || header !== cookie) {
      throw new ApiError(403, "CSRF_BLOCKED", "A valid CSRF token is required");
    }
  }
  return session;
}

export async function authenticateUser(emailInput: string, password: string): Promise<AuthContext | null> {
  const email = emailInput.trim().toLowerCase();
  const [user] = await db.select({ id: users.id, email: users.email, passwordHash: users.passwordHash })
    .from(users).where(and(eq(users.email, email), isNull(users.disabledAt))).limit(1);
  if (!user) {
    const salt = Buffer.alloc(16);
    await scrypt(password, salt, PASSWORD_KEY_BYTES, { N: PASSWORD_COST, r: PASSWORD_BLOCK_SIZE, p: PASSWORD_PARALLELIZATION, maxmem: PASSWORD_MAXMEM });
    return null;
  }
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;
  const [membership] = await db.select({ tenantId: memberships.tenantId, role: memberships.role })
    .from(memberships).where(eq(memberships.userId, user.id)).orderBy(memberships.createdAt).limit(1);
  if (!membership) return null;
  return { userId: user.id, email: user.email, tenantId: membership.tenantId, role: membership.role as TenantRole };
}

export function setSessionCookie(response: Response, token: string) {
  const secure = secureCookies() ? "; Secure" : "";
  response.headers.append("set-cookie", `${sessionCookieName()}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
  return response;
}

export function clearSessionCookie(response: Response) {
  const secure = secureCookies() ? "; Secure" : "";
  response.headers.append("set-cookie", `${sessionCookieName()}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
  return response;
}

export async function deleteRequestSession(request: Request): Promise<void> {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const pair = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${sessionCookieName()}=`));
  const token = pair?.slice(sessionCookieName().length + 1);
  if (token && token.length <= 128) await db.delete(sessions).where(eq(sessions.tokenHash, tokenDigest(token)));
}

export function assertTenantAdmin(session: AuthContext) {
  if (session.role !== "admin") throw new ApiError(403, "FORBIDDEN", "Tenant administrator role required");
}

export const BOOTSTRAP_TENANT = BOOTSTRAP_TENANT_ID;
