import { describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({ insert: vi.fn(), select: vi.fn() }));
vi.mock("@/db", () => ({ db: dbMock }));

import { assertPreAuthCsrf, assertTenantAdmin, ensureBootstrapAdmin, hashPassword, requireRequestSession, verifyPassword } from "@/lib/auth";

describe("authentication primitives", () => {
  it("hashes passwords with a unique salt and verifies without timing-sensitive string comparison", async () => {
    const first = await hashPassword("a-long-passphrase-123");
    const second = await hashPassword("a-long-passphrase-123");
    expect(first).not.toBe(second);
    expect(await verifyPassword("a-long-passphrase-123", first)).toBe(true);
    expect(await verifyPassword("wrong-password", first)).toBe(false);
    expect(await verifyPassword("anything", "plain-text-password")).toBe(false);
  });

  it("rejects short and oversized passwords before hashing", async () => {
    await expect(hashPassword("short")).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
    await expect(hashPassword("x".repeat(129))).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
  });

  it("does not attach an existing email account as the bootstrap administrator", async () => {
    const oldEmail = process.env.BOOTSTRAP_ADMIN_EMAIL;
    const oldPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    process.env.BOOTSTRAP_ADMIN_EMAIL = "existing@example.test";
    process.env.BOOTSTRAP_ADMIN_PASSWORD = "a-long-bootstrap-password";
    dbMock.insert.mockImplementation(() => ({ values: () => ({ onConflictDoNothing: async () => undefined }) }));
    dbMock.select.mockImplementation(() => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }));
    try {
      await expect(ensureBootstrapAdmin()).rejects.toThrow(/refusing to grant administrator access/);
      expect(dbMock.insert).toHaveBeenCalledTimes(2);
    } finally {
      dbMock.insert.mockReset();
      dbMock.select.mockReset();
      if (oldEmail === undefined) delete process.env.BOOTSTRAP_ADMIN_EMAIL;
      else process.env.BOOTSTRAP_ADMIN_EMAIL = oldEmail;
      if (oldPassword === undefined) delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
      else process.env.BOOTSTRAP_ADMIN_PASSWORD = oldPassword;
    }
  });

  it("restricts administrative operations to tenant administrators", () => {
    expect(() => assertTenantAdmin({ userId: "u1", email: "user@example.test", tenantId: "t1", role: "user" })).toThrowError(expect.objectContaining({ status: 403, code: "FORBIDDEN" }));
    expect(() => assertTenantAdmin({ userId: "u2", email: "admin@example.test", tenantId: "t1", role: "admin" })).not.toThrow();
  });

  it("requires a matching pre-auth CSRF cookie and header for login", () => {
    const valid = new Request("https://app.example/api/auth/login", {
      method: "POST",
      headers: { origin: "https://app.example", cookie: "flowpilot_csrf=nonce", "x-csrf-token": "nonce" },
    });
    expect(() => assertPreAuthCsrf(valid)).not.toThrow();
    const mismatch = new Request("https://app.example/api/auth/login", {
      method: "POST",
      headers: { origin: "https://app.example", cookie: "flowpilot_csrf=other", "x-csrf-token": "nonce" },
    });
    expect(() => assertPreAuthCsrf(mismatch)).toThrowError(expect.objectContaining({ status: 403, code: "CSRF_BLOCKED" }));
  });

  it("rejects cross-origin state changes before looking up a session", async () => {
    const request = new Request("https://app.example/api/workflows", {
      method: "POST",
      headers: { origin: "https://attacker.example", cookie: "flowpilot_session=invalid" },
    });
    await expect(requireRequestSession(request)).rejects.toMatchObject({ status: 403, code: "CSRF_BLOCKED" });
  });

  it("requires an authenticated session for same-origin state changes", async () => {
    const request = new Request("https://app.example/api/workflows", {
      method: "POST",
      headers: { origin: "https://app.example" },
    });
    await expect(requireRequestSession(request)).rejects.toMatchObject({ status: 401, code: "UNAUTHENTICATED" });
  });
});
