import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireSession: vi.fn(), listResearchDevices: vi.fn(), loadFleetSnapshot: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireSession: mocks.requireSession }));
vi.mock("@/lib/data/research", () => ({ listResearchDevices: mocks.listResearchDevices }));
vi.mock("@/lib/data/fleet", () => ({ loadFleetSnapshot: mocks.loadFleetSnapshot }));

import ResearchPage from "@/app/(monitor)/research/page";
import ResearchLoading from "@/app/(monitor)/research/loading";
import { ResearchError } from "@/lib/research";

describe("research page access", () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.requireSession.mockResolvedValue({ user: { id: "user-1" } }); mocks.listResearchDevices.mockResolvedValue([]); mocks.loadFleetSnapshot.mockResolvedValue([]); });

  it("requires a session before loading the device selector", async () => {
    mocks.requireSession.mockRejectedValue(new Error("redirect:/login"));
    await expect(ResearchPage()).rejects.toThrow("redirect:/login");
    expect(mocks.listResearchDevices).not.toHaveBeenCalled();
  });

  it("renders a useful first-run state and an announced loading state", async () => {
    const html = renderToStaticMarkup(await ResearchPage());
    expect(mocks.listResearchDevices).toHaveBeenCalledOnce();
    expect(html).toContain("Research comparisons");
    expect(html).toContain("No field devices yet");
    expect(renderToStaticMarkup(<ResearchLoading />)).toContain('role="status"');
  });

  it("explains a selector size limit without presenting it as a database failure", async () => {
    mocks.listResearchDevices.mockRejectedValue(new ResearchError(422, "research-device-choice-limit", "Research choices exceed the supported device limit."));
    const html = renderToStaticMarkup(await ResearchPage());
    expect(html).toContain("Research choices exceed the supported device limit.");
    expect(html).not.toContain("No field devices yet");
  });
});
