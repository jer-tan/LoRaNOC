import { defaultAc } from "better-auth/plugins/admin/access";

export const betterAuthRoles = {
  admin: defaultAc.newRole({
    user: ["create", "list", "set-role", "delete"],
    session: [],
  }),
  user: defaultAc.newRole({
    user: [],
    session: [],
  }),
};
