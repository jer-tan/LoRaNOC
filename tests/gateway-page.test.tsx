import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireSession: mocks.session }));

import GatewaysPage from "@/app/(monitor)/gateways/page";

describe("gateway page access", () => {
  beforeEach(() => vi.resetAllMocks());
  it("requires a session before rendering the explorer", async () => {
    mocks.session.mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(GatewaysPage()).rejects.toThrow("REDIRECT:/login");
    mocks.session.mockResolvedValue({ user: { role: "user" } });
    expect(await GatewaysPage()).toBeTruthy();
  });
});
