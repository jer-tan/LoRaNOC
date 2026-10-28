import type { ApiKeyConfigurationOptions } from "@better-auth/api-key";

export const API_KEY_LIFETIME_DAYS = 90;
export const DEVICE_READ_PERMISSION = { device: ["read"] };

export const apiKeyOptions = {
  defaultPrefix: "loranoc_",
  requireName: true,
  startingCharactersConfig: { shouldStore: true, charactersLength: 12 },
  keyExpiration: {
    defaultExpiresIn: API_KEY_LIFETIME_DAYS * 24 * 60 * 60,
    disableCustomExpiresTime: true,
  },
  permissions: { defaultPermissions: DEVICE_READ_PERMISSION },
  // Apply request rate limits at the deployment edge. Keep API keys from
  // becoming general Better Auth sessions or authorizing other API routes.
  rateLimit: { enabled: false },
  enableSessionForAPIKeys: false,
} satisfies ApiKeyConfigurationOptions;
