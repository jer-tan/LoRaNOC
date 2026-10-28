import { apiKey } from "@better-auth/api-key";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { describe, expect, it } from "vitest";

import { API_KEY_LIFETIME_DAYS, apiKeyOptions, DEVICE_READ_PERMISSION } from "@/lib/api-key-options";

describe("Better Auth API keys", () => {
  it("creates a hashed, time-limited key, enforces ownership, and revokes it", async () => {
    const records: Record<string, unknown[]> = { user: [], session: [], account: [], verification: [], apikey: [] };
    const testAuth = betterAuth({
      baseURL: "http://localhost:3000",
      secret: "test-only-secret-that-is-longer-than-32-characters",
      database: memoryAdapter(records),
      emailAndPassword: { enabled: true },
      plugins: [apiKey(apiKeyOptions)],
      logger: { disabled: true },
      advanced: { disableOriginCheck: false, disableCSRFCheck: false },
    });
    async function signUp(email: string) {
      const response = await testAuth.api.signUpEmail({
        body: { name: "Researcher", email, password: "a-long-test-password" }, asResponse: true,
      });
      expect(response.status).toBe(200);
      const cookie = response.headers.get("set-cookie")?.split(";")[0];
      expect(cookie).toBeTruthy();
      return new Headers({ cookie: cookie! });
    }

    const owner = await signUp("owner@example.com");
    const other = await signUp("other@example.com");
    const created = await testAuth.api.createApiKey({ headers: owner, body: { name: "Research script" } });
    expect(created.key).toMatch(/^loranoc_[A-Za-z]{64}$/);
    expect(records.apikey).toHaveLength(1);
    expect((records.apikey[0] as { key: string }).key).not.toBe(created.key);
    const lifetime = created.expiresAt!.getTime() - created.createdAt.getTime();
    expect(lifetime).toBeGreaterThan((API_KEY_LIFETIME_DAYS - 1) * 86_400_000);
    expect(lifetime).toBeLessThan((API_KEY_LIFETIME_DAYS + 1) * 86_400_000);
    const verified = await testAuth.api.verifyApiKey({ body: { key: created.key, permissions: DEVICE_READ_PERMISSION } });
    expect(verified.valid).toBe(true);
    expect(verified.key?.permissions).toEqual(DEVICE_READ_PERMISSION);
    expect((await testAuth.api.verifyApiKey({ body: { key: created.key, permissions: { admin: ["write"] } } })).valid).toBe(false);
    expect(await testAuth.api.getSession({ headers: new Headers({ "x-api-key": created.key }) })).toBeNull();
    expect(await testAuth.api.getSession({ headers: new Headers({ authorization: `Bearer ${created.key}` }) })).toBeNull();
    const listed = await testAuth.api.listApiKeys({ headers: owner, query: {} });
    expect(listed.apiKeys).toHaveLength(1);
    expect(listed.apiKeys[0]).not.toHaveProperty("key");

    const crossOrigin = await testAuth.handler(new Request("http://localhost:3000/api/auth/api-key/create", {
      method: "POST",
      headers: { cookie: owner.get("cookie")!, origin: "https://untrusted.example", "content-type": "application/json" },
      body: JSON.stringify({ name: "Untrusted" }),
    }));
    expect(crossOrigin.status).toBe(403);
    expect(records.apikey).toHaveLength(1);

    await expect(testAuth.api.deleteApiKey({ headers: other, body: { keyId: created.id } })).rejects.toThrow();
    expect((await testAuth.api.verifyApiKey({ body: { key: created.key, permissions: DEVICE_READ_PERMISSION } })).valid).toBe(true);
    await testAuth.api.deleteApiKey({ headers: owner, body: { keyId: created.id } });
    expect((await testAuth.api.verifyApiKey({ body: { key: created.key, permissions: DEVICE_READ_PERMISSION } })).valid).toBe(false);

    const expired = await testAuth.api.createApiKey({ headers: owner, body: { name: "Expired key" } });
    const expiredRecord = records.apikey.find((item) => (item as { id: string }).id === expired.id) as { expiresAt: Date };
    expiredRecord.expiresAt = new Date(Date.now() - 1000);
    expect((await testAuth.api.verifyApiKey({ body: { key: expired.key, permissions: DEVICE_READ_PERMISSION } })).valid).toBe(false);
  });
});
