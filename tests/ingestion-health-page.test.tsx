import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), health: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireSession: mocks.session }));
vi.mock("@/lib/data/ingestion-health", () => ({ getIngestionHealth: mocks.health }));

import HealthPage from "@/app/(monitor)/health/page";
import HealthLoading from "@/app/(monitor)/health/loading";

describe("ingestion health page", () => {
  beforeEach(() => vi.resetAllMocks());

  it("checks the browser session before querying diagnostic data", async () => {
    mocks.session.mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(HealthPage()).rejects.toThrow("REDIRECT:/login");
    expect(mocks.health).not.toHaveBeenCalled();
  });

  it("renders the authenticated initial snapshot and an independent loading state", async () => {
    mocks.session.mockResolvedValue({ user: { id: "reader" } });
    mocks.health.mockResolvedValue({ asOf: "2026-11-03T12:30:00Z" });
    const page = await HealthPage();
    expect(page.props.initial).toMatchObject({ asOf: "2026-11-03T12:30:00Z" });
    expect(HealthLoading()).toBeTruthy();
  });
});
