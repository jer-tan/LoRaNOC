import { describe, expect, it } from "vitest";

import { isExpiredSessionResponse } from "@/lib/client-session";

describe("live polling session expiry", () => {
  it("identifies 401 as the terminal polling response", () => {
    expect(isExpiredSessionResponse({ status: 401 })).toBe(true);
    expect(isExpiredSessionResponse({ status: 500 })).toBe(false);
    expect(isExpiredSessionResponse({ status: 200 })).toBe(false);
  });
});
