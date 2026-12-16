/** Built-in demo endpoints used by seed workflows. Shared by the HTTP routes and `internal:` URLs. */
const g = globalThis as typeof globalThis & { __flowpilotFlaky?: Map<string, number> };
const counters = (g.__flowpilotFlaky ??= new Map<string, number>());

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function clampInt(v: string | null, def: number, min: number, max: number): number {
  const n = v === null ? def : Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}

function flaky(url: URL, tenantId?: string): Response {
  const key = url.searchParams.get("key");
  if (!key) return json({ error: { code: "BAD_REQUEST", message: "Missing ?key=" } }, 400);
  const counterKey = `${tenantId ?? "internal"}:${key}`;
  const failTimes = clampInt(url.searchParams.get("failTimes"), 2, 0, 10);
  const calls = (counters.get(counterKey) ?? 0) + 1;
  counters.set(counterKey, calls);
  if (counters.size > 5000) counters.delete(counters.keys().next().value as string);
  if (calls <= failTimes) {
    return json({ error: { code: "SERVICE_UNAVAILABLE", message: `Simulated outage (call ${calls} of ${failTimes} failing)` } }, 503);
  }
  return json({ ok: true, key, attempt: calls, message: `Recovered after ${calls - 1} failed call(s)` });
}

function alwaysFail(): Response {
  return json({ error: { code: "DEMO_ALWAYS_FAIL", message: "This endpoint always fails with HTTP 500" } }, 500);
}

const MAX_ECHO_BYTES = 1_048_576;

async function echo(req: Request, url: URL): Promise<Response> {
  if (req.method === "GET") return json({ query: Object.fromEntries(url.searchParams) });
  const declaredLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_ECHO_BYTES) return json({ error: { code: "BODY_TOO_LARGE", message: "Echo body exceeds 1 MiB" } }, 413);
  let text = "";
  if (req.body) {
    const reader = req.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_ECHO_BYTES) {
          await reader.cancel().catch(() => undefined);
          return json({ error: { code: "BODY_TOO_LARGE", message: "Echo body exceeds 1 MiB" } }, 413);
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
  }
  try {
    return json(JSON.parse(text));
  } catch {
    return new Response(text, { status: 200, headers: { "content-type": "text/plain" } });
  }
}

function slow(req: Request, url: URL): Promise<Response> {
  const ms = clampInt(url.searchParams.get("ms"), 3000, 0, 10000);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(json({ ok: true, waitedMs: ms })), ms);
    req.signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

export async function routeDemo(req: Request, tenantId?: string): Promise<Response> {
  const url = new URL(req.url);
  const name = url.pathname.replace(/^\/api\/demo\//, "").replace(/\/$/, "");
  switch (name) {
    case "flaky":
      return flaky(url, tenantId);
    case "always-fail":
      return alwaysFail();
    case "echo":
      return echo(req, url);
    case "slow":
      return slow(req, url);
    default:
      return json({ error: { code: "NOT_FOUND", message: `Unknown demo endpoint "${name}"` } }, 404);
  }
}
