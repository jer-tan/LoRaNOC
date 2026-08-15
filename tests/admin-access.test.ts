import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  access: { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) } as
    | { ok: true; session: { user: { id: string; role: string } } }
    | { ok: false; response: Response },
}));

const authApi = vi.hoisted(() => ({
  listUsers: vi.fn(),
  createUser: vi.fn(),
  setRole: vi.fn(),
  removeUser: vi.fn(),
}));

const safety = vi.hoisted(() => ({
  checkRoleChange: vi.fn(),
  checkUserRemoval: vi.fn(),
}));

vi.mock("@/lib/require-session", () => ({ requireApiAdmin: vi.fn(async () => state.access) }));
vi.mock("@/lib/auth", () => ({ auth: { api: authApi } }));
vi.mock("@/lib/admin/users", () => safety);

import { DELETE, GET, PATCH, POST } from "@/app/api/admin/users/route";

const baseUrl = "http://localhost/api/admin/users";
const mutationHeaders = { "Content-Type": "application/json", Origin: "http://localhost" };

function adminAccess() {
  state.access = { ok: true, session: { user: { id: "admin-1", role: "admin" } } };
}

describe("account management access policy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.access = { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    safety.checkRoleChange.mockResolvedValue({ allowed: true });
    safety.checkUserRemoval.mockResolvedValue({ allowed: true });
  });

  it("rejects unauthenticated and non-admin account requests before Better Auth", async () => {
    const unauthenticated = await GET(new Request(baseUrl));
    state.access = { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
    const regularUser = await GET(new Request(baseUrl));

    expect(unauthenticated.status).toBe(401);
    expect(regularUser.status).toBe(403);
    expect(authApi.listUsers).not.toHaveBeenCalled();
  });

  it("lists only the safe account fields for an administrator", async () => {
    adminAccess();
    authApi.listUsers.mockResolvedValue({
      users: [{
        id: "user-1", name: "Researcher", email: "researcher@example.com", emailVerified: false,
        role: "user", createdAt: new Date("2026-08-15T01:00:00Z"), password: "must-not-leak",
      }],
      total: 1,
    });

    const response = await GET(new Request(`${baseUrl}?field=email&q=researcher&page=1`));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.users[0]).toEqual(expect.objectContaining({ id: "user-1", role: "user" }));
    expect(body.users[0]).not.toHaveProperty("password");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("creates a credentialed user through Better Auth for a same-origin administrator request", async () => {
    adminAccess();
    authApi.createUser.mockResolvedValue({ user: { id: "user-2" } });
    const response = await POST(new Request(baseUrl, {
      method: "POST",
      headers: mutationHeaders,
      body: JSON.stringify({ name: "Engineer", email: "ENGINEER@example.com", password: "long-password-123", role: "user" }),
    }));

    expect(response.status).toBe(201);
    expect(authApi.createUser).toHaveBeenCalledWith(expect.objectContaining({
      body: { name: "Engineer", email: "engineer@example.com", password: "long-password-123", role: "user" },
    }));
  });

  it("rejects cross-origin mutations", async () => {
    adminAccess();
    const response = await POST(new Request(baseUrl, {
      method: "POST",
      headers: { ...mutationHeaders, Origin: "https://attacker.example" },
      body: JSON.stringify({ name: "Engineer", email: "engineer@example.com", password: "long-password-123", role: "user" }),
    }));

    expect(response.status).toBe(403);
    expect(authApi.createUser).not.toHaveBeenCalled();
  });

  it("enforces role and deletion safety checks before Better Auth mutations", async () => {
    adminAccess();
    safety.checkRoleChange.mockResolvedValueOnce({ allowed: false, reason: "At least one administrator must remain." });
    safety.checkUserRemoval.mockResolvedValueOnce({ allowed: false, reason: "You cannot delete your own account." });

    const roleResponse = await PATCH(new Request(baseUrl, {
      method: "PATCH", headers: mutationHeaders, body: JSON.stringify({ userId: "admin-1", role: "user" }),
    }));
    const deleteResponse = await DELETE(new Request(baseUrl, {
      method: "DELETE", headers: mutationHeaders, body: JSON.stringify({ userId: "admin-1" }),
    }));

    expect(roleResponse.status).toBe(400);
    expect(deleteResponse.status).toBe(400);
    expect(authApi.setRole).not.toHaveBeenCalled();
    expect(authApi.removeUser).not.toHaveBeenCalled();
  });
});
