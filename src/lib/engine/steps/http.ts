import { httpConfigSchema } from "@/lib/validation/workflow";
import { StepError } from "../errors";
import { INTERNAL_PREFIX, internalFetch } from "../internal";
import { registerStep } from "../registry";
import { assertPublicUrl } from "../ssrf";
import type { EngineServices } from "../types";

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

async function safeFetch(
  startUrl: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal },
  services: EngineServices,
): Promise<Response> {
  let url: URL;
  try {
    url = new URL(startUrl);
  } catch {
    throw new StepError(`Invalid URL: "${startUrl}"`, "INVALID_URL", false);
  }
  const doFetch = services.fetchImpl ?? fetch;
  let method = init.method;
  let body = init.body;
  for (let hop = 0; hop <= 5; hop++) {
    await assertPublicUrl(url, services.lookup);
    let res: Response;
    try {
      res = await doFetch(url, { method, headers: init.headers, body, signal: init.signal, redirect: "manual" });
    } catch (e) {
      if (init.signal.aborted) throw e;
      const cause = (e as { cause?: { code?: string; message?: string } }).cause;
      throw new StepError(`Network error: ${cause?.code ?? cause?.message ?? (e as Error).message}`, "NETWORK_ERROR", true);
    }
    const loc = res.headers.get("location");
    if (REDIRECTS.has(res.status) && loc) {
      url = new URL(loc, url);
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === "POST")) {
        method = "GET";
        body = undefined;
      }
      continue;
    }
    return res;
  }
  throw new StepError("Too many redirects", "TOO_MANY_REDIRECTS", false);
}

registerStep({
  type: "http_request",
  label: "HTTP request",
  description: "Calls an HTTP endpoint. Fails on non-2xx. Output: { status, headers, data }.",
  configSchema: httpConfigSchema,
  async execute(ctx, cfg) {
    const started = Date.now();
    const url = String(cfg.url).trim();
    const method = cfg.method;
    const headers: Record<string, string> = { "user-agent": "FlowPilot/1.0", accept: "application/json, text/plain;q=0.9, */*;q=0.5" };
    for (const [k, v] of Object.entries(cfg.headers ?? {})) headers[k.toLowerCase()] = String(v);
    let body: string | undefined;
    if (method !== "GET" && cfg.body !== undefined && cfg.body !== null) {
      if (typeof cfg.body === "string") body = cfg.body;
      else {
        body = JSON.stringify(cfg.body);
        headers["content-type"] ??= "application/json";
      }
    }
    const init = { method, headers, body, signal: ctx.signal };
    const res = url.startsWith(INTERNAL_PREFIX) ? await internalFetch(url, init) : await safeFetch(url, init, ctx.services);
    const text = await res.text();
    ctx.log(`${method} ${url} → ${res.status} ${res.statusText} in ${Date.now() - started}ms`);
    if (!res.ok) {
      const snippet = text.length > 300 ? `${text.slice(0, 300)}…` : text;
      const retryable = res.status >= 500 || res.status === 408 || res.status === 429;
      throw new StepError(`HTTP ${res.status} ${res.statusText || ""} from ${method} ${url}`.replace(/\s+/g, " ").trim() + (snippet ? ` — ${snippet}` : ""), `HTTP_${res.status}`, retryable);
    }
    let data: unknown = text;
    if (cfg.expects === "json") {
      if (text.trim() === "") data = null;
      else {
        try {
          data = JSON.parse(text);
        } catch {
          throw new StepError("Expected a JSON response but the body was not valid JSON", "BAD_RESPONSE", false);
        }
      }
    }
    const outHeaders: Record<string, string> = {};
    res.headers.forEach((v, k) => (outHeaders[k] = v));
    return { output: { status: res.status, headers: outHeaders, data } };
  },
});
