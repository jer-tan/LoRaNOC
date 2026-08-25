import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { UplinkExportDialog } from "@/components/dashboard/UplinkExportDialog";

describe("uplink export dialog", () => {
  it("offers duration and count scopes and explains the active feed filters", () => {
    const html = renderToStaticMarkup(
      <UplinkExportDialog filters={{ deviceId: "node-1", search: "campus" }} />,
    );

    expect(html).toContain("Export JSON");
    expect(html).toContain("Recent duration");
    expect(html).toContain("Latest records");
    expect(html).toContain("Last 24 hours");
    expect(html).toContain("Device node-1");
    expect(html).toContain("Search: campus");
  });
});
