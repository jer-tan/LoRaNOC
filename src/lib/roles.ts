export const platformRoles = ["user", "admin"] as const;

export type PlatformRole = (typeof platformRoles)[number];

export function isAdminRole(role: unknown): boolean {
  return typeof role === "string" && role.split(",").some((value) => value.trim() === "admin");
}
