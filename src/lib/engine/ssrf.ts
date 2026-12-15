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
    if (a === 192 && ((b === 0 && c === 0) || (b === 0 && c === 2) || (b === 88 && c === 99))) return true;
    if (a === 198 && ((b === 18 || b === 19) || (b === 51 && c === 100))) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    const halves = lower.split("::");
    if (halves.length > 2) return true;
    const parseWords = (part: string) => {
      if (!part) return [];
      const segments = part.split(":");
      const last = segments.at(-1)!;
      if (last.includes(".")) {
        const octets = last.split(".").map(Number);
        if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
        segments.splice(-1, 1, ((octets[0] << 8) | octets[1]).toString(16), ((octets[2] << 8) | octets[3]).toString(16));
      }
      if (segments.some((word) => !/^[0-9a-f]{1,4}$/.test(word))) return null;
      return segments.map((word) => parseInt(word, 16));
    };
    const left = parseWords(halves[0]);
    const right = parseWords(halves[1] ?? "");
    if (!left || !right) return true;
    const missing = 8 - left.length - right.length;
    if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return true;
    const words = [...left, ...Array(missing).fill(0), ...right];
    if (words.length !== 8) return true;
    if (words.slice(0, 5).every((word) => word === 0) && words[5] === 0xffff) {
      return isPrivateIp(`${words[6] >> 8}.${words[6] & 255}.${words[7] >> 8}.${words[7] & 255}`);
    }
    // Only globally-routable unicast (2000::/3) is permitted. This also rejects
    // unspecified, loopback, ULA, link-local, multicast, and IPv4-compatible forms.
    if (words[0] < 0x2000 || words[0] > 0x3fff) return true;
    if ((words[0] === 0x2001 && (words[1] === 0x0db8 || words[1] === 0x0000)) || words[0] === 0x2002 || words[0] === 0x3fff) return true;
    return false;
  }
  return false;
}

const defaultLookup: LookupFn = (host) => dns.lookup(host, { all: true });

/** Throws a non-retryable StepError unless the URL points at the public internet. */
export async function assertPublicUrl(url: URL, lookup: LookupFn = defaultLookup): Promise<{ address: string; family: number }[]> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new StepError(`Blocked protocol "${url.protocol}" — only http(s) is allowed`, "SSRF_BLOCKED", false);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const blockedName = host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal");
  if (blockedName || isPrivateIp(host)) {
    throw new StepError(`Blocked request to private/local address "${host}". Use internal:/api/demo/... for built-in demo endpoints.`, "SSRF_BLOCKED", false);
  }
  const literalFamily = isIP(host);
  if (literalFamily) return [{ address: host, family: literalFamily }];
  let addrs: { address: string; family: number }[];
  try {
    addrs = await lookup(host);
  } catch (e) {
    throw new StepError(`DNS lookup failed for "${host}": ${(e as Error).message}`, "DNS_ERROR", true);
  }
  if (addrs.length === 0) {
    throw new StepError(`DNS lookup returned no addresses for "${host}"`, "DNS_ERROR", true);
  }
  for (const a of addrs) {
    if (isPrivateIp(a.address)) {
      throw new StepError(`Blocked: "${host}" resolves to private address ${a.address}`, "SSRF_BLOCKED", false);
    }
  }
  return addrs;
}
