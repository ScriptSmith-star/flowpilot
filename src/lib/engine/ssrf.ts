import { isIP } from "node:net";
import dns from "node:dns/promises";
import { StepError } from "./errors";
import type { LookupFn } from "./types";

export function isPrivateIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) {
    const [a, b, c] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    if (/^f[cd]/.test(lower)) return true; // fc00::/7
    if (/^fe[89ab]/.test(lower)) return true; // fe80::/10
    if (lower.startsWith("ff")) return true; // multicast
    return false;
  }
  return false;
}

const defaultLookup: LookupFn = (host) => dns.lookup(host, { all: true });

/** Throws a non-retryable StepError unless the URL points at the public internet. */
export async function assertPublicUrl(url: URL, lookup: LookupFn = defaultLookup): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new StepError(`Blocked protocol "${url.protocol}" — only http(s) is allowed`, "SSRF_BLOCKED", false);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const blockedName = host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal");
  if (blockedName || isPrivateIp(host)) {
    throw new StepError(`Blocked request to private/local address "${host}". Use internal:/api/demo/... for built-in demo endpoints.`, "SSRF_BLOCKED", false);
  }
  if (isIP(host)) return;
  let addrs: { address: string }[];
  try {
    addrs = await lookup(host);
  } catch (e) {
    throw new StepError(`DNS lookup failed for "${host}": ${(e as Error).message}`, "DNS_ERROR", true);
  }
  for (const a of addrs) {
    if (isPrivateIp(a.address)) {
      throw new StepError(`Blocked: "${host}" resolves to private address ${a.address}`, "SSRF_BLOCKED", false);
    }
  }
}
