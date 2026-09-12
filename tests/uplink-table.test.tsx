import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { UplinkTable } from "@/components/dashboard/UplinkTable";

describe("uplink table radio metadata", () => {
  it("shows the derived DR, channel, modulation, and frequency", () => {
    const html = renderToStaticMarkup(
      <UplinkTable
        endpoint="http://localhost:3000"
        items={[{
          id: "1",
          deviceId: "node-1",
          applicationId: "app-1",
          receivedAt: "2026-08-25T12:00:00.000Z",
          serverReceivedAt: "2026-08-25T12:00:00.000Z",
          gatewayId: "gateway-1",
          fCnt: "42",
          fPort: 1,
          rssi: -82,
          snr: 7.5,
          frequency: "923200000",
          spreadingFactor: 7,
          bandwidth: 125_000,
          dataRate: 5,
          channel: 0,
          decodedPayload: { temperature: 31.4 },
        }]}
        newIds={new Set()}
        onInspect={() => undefined}
      />,
    );

    expect(html).toContain("DR5");
    expect(html).toContain("Ch0");
    expect(html).toContain("SF7 / 125 kHz");
    expect(html).toContain("923.2 MHz");
    expect(html).toContain("<th>Date / Time</th>");
    const displayedDateTime = new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium", timeStyle: "medium",
    }).format(new Date("2026-08-25T12:00:00.000Z"));
    expect(html).toContain(`>${displayedDateTime}</td>`);
  });
});
