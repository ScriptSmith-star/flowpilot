import { describe, expect, it } from "vitest";
import { assertPublicUrl, isPrivateIp } from "@/lib/engine/ssrf";

describe("ssrf guard", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"])("%s is private", (ip) => {
    expect(isPrivateIp(ip)).toBe(true);
  });
  it.each(["8.8.8.8", "93.184.216.34", "172.32.0.1", "2606:4700:4700::1111"])("%s is public", (ip) => {
    expect(isPrivateIp(ip)).toBe(false);
  });
  it("blocks localhost and non-http protocols", async () => {
    await expect(assertPublicUrl(new URL("http://localhost/x"))).rejects.toThrow(/Blocked/);
    await expect(assertPublicUrl(new URL("http://169.254.169.254/latest"))).rejects.toThrow(/Blocked/);
    await expect(assertPublicUrl(new URL("file:///etc/passwd"))).rejects.toThrow(/protocol/);
  });
});
