import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ApiReference } from "@/components/api/ApiReference";

describe("API reference", () => {
  it("explains authentication, request filters, responses, and downloading the contract", () => {
    const html = renderToStaticMarkup(<ApiReference baseUrl="https://monitor.example" />);
    expect(html).toContain("/api/devices/{deviceId}/readings");
    expect(html).toContain("Device ID");
    expect(html).toContain("Send request");
    expect(html).toContain("Your API keys");
    expect(html).toContain("Set up your terminal");
    expect(html).toContain("Authorization: Bearer $LORANOC_API_KEY");
    expect(html).toContain("Select a device");
    expect(html).toContain("history.nextBeforeId");
    expect(html).toContain("application/problem+json");
    expect(html).toContain('href="/api/openapi/device-readings"');
    expect(html).toContain("No request sent yet");
  });
});
