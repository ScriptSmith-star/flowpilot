import { routeDemo } from "@/lib/demo/handlers";
import { StepError } from "./errors";

export const INTERNAL_PREFIX = "internal:";
const ALLOWED_PREFIX = "/api/demo/";

/** Dispatches `internal:/api/demo/...` calls in-process (no network, no SSRF surface). */
export async function internalFetch(
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal; tenantId?: string },
): Promise<Response> {
  const path = url.slice(INTERNAL_PREFIX.length);
  if (!path.startsWith(ALLOWED_PREFIX) || path.includes("..")) {
    throw new StepError(`internal: URLs may only target ${ALLOWED_PREFIX}* (got "${path}")`, "SSRF_BLOCKED", false);
  }
  const req = new Request(`http://internal.flowpilot${path}`, {
    method: init.method,
    headers: init.headers,
    body: init.method === "GET" || init.method === "HEAD" ? undefined : init.body,
    signal: init.signal,
  });
  return routeDemo(req, init.tenantId);
}
