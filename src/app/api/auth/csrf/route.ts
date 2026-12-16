import { randomBytes } from "node:crypto";
import { ApiError, route } from "@/lib/api";
import { getRequestSession, setCsrfCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const GET = route(async (req: Request) => {
  if (await getRequestSession(req)) throw new ApiError(409, "SESSION_EXISTS", "A session is already active");
  const token = randomBytes(32).toString("base64url");
  const response = Response.json({ csrfToken: token }, { headers: { "cache-control": "no-store" } });
  return setCsrfCookie(response, token);
});
