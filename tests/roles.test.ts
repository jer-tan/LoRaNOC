import { describe, expect, it } from "vitest";

import { betterAuthRoles } from "@/lib/auth-access";
import { isAdminRole } from "@/lib/roles";

describe("platform roles", () => {
  it("recognizes only an explicit admin role", () => {
    expect(isAdminRole("admin")).toBe(true);
    expect(isAdminRole("user,admin")).toBe(true);
    expect(isAdminRole("user")).toBe(false);
    expect(isAdminRole("administrator")).toBe(false);
    expect(isAdminRole(null)).toBe(false);
  });

  it("limits the Better Auth admin role to account-management operations", () => {
    expect(betterAuthRoles.admin.authorize({ user: ["create", "list", "set-role", "delete"] }).success).toBe(true);
    expect(betterAuthRoles.admin.authorize({ user: ["ban"] }).success).toBe(false);
    expect(betterAuthRoles.admin.authorize({ user: ["impersonate"] }).success).toBe(false);
    expect(betterAuthRoles.user.authorize({ user: ["list"] }).success).toBe(false);
  });
});
