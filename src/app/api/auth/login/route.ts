import { z } from "zod";
import { ApiError, readJson, route } from "@/lib/api";
import { assertPreAuthCsrf, authenticateUser, createSession, setCsrfCookie, setSessionCookie } from "@/lib/auth";

const schema = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(128) });
const attempts = new Map<string, { count: number; resetAt: number }>();

export const dynamic = "force-dynamic";
export const POST = route(async (req: Request) => {
  assertPreAuthCsrf(req);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const now = Date.now();
  if (attempts.size > 10_000) {
    for (const [key, value] of attempts) if (value.resetAt <= now) attempts.delete(key);
    if (attempts.size > 10_000) attempts.delete(attempts.keys().next().value!);
  }
  const current = attempts.get(ip);
  if (current && current.resetAt > now && current.count >= 10) throw new ApiError(429, "LOGIN_RATE_LIMITED", "Too many sign-in attempts. Try again later.");
  if (!current || current.resetAt <= now) attempts.set(ip, { count: 1, resetAt: now + 15 * 60_000 });
  else current.count++;

  const { email, password } = schema.parse(await readJson(req));
  const user = await authenticateUser(email, password);
  if (!user) throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
  attempts.delete(ip);
  const { token, csrfToken } = await createSession(user.userId, user.tenantId);
  const response = setSessionCookie(Response.json({ ok: true }), token);
  return setCsrfCookie(response, csrfToken);
});
