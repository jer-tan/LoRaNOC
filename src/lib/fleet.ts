import { DEVICE_ONLINE_WINDOW_MS } from "@/lib/device-status";
import { getSensorReadings } from "@/lib/formatters/sensors";
import type { DeviceAlert, DeviceIdentity, FleetDevice, FleetDeviceInput } from "@/lib/operations-types";

export const FLEET_SNAPSHOT_LIMIT = 1000;

export function deviceKey(identity: DeviceIdentity) {
  return JSON.stringify([identity.applicationId || "", identity.deviceId]);
}

export function deviceHref(identity: DeviceIdentity) {
  return `/devices/${encodeURIComponent(identity.deviceId)}?applicationId=${encodeURIComponent(identity.applicationId ?? "")}`;
}

export function deriveFleetDevice(input: FleetDeviceInput, asOf: Date): FleetDevice {
  const onlineWindowSeconds = input.inventory
    ? input.inventory.expectedIntervalSeconds * input.inventory.allowedMissedIntervals
    : DEVICE_ONLINE_WINDOW_MS / 1000;
  const anchor = input.lastReceivedAt ?? input.inventory?.registeredAt;
  const deadline = anchor ? Date.parse(anchor) + onlineWindowSeconds * 1000 : NaN;
  const state = input.inventory?.maintenance ? "maintenance" : !input.lastReceivedAt ? "never_seen"
    : asOf.getTime() >= deadline ? "overdue" : "reporting";
  return {
    ...input, key: deviceKey(input), state, onlineWindowSeconds,
    overdueAt: Number.isFinite(deadline) ? new Date(deadline).toISOString() : null,
    asOf: asOf.toISOString(),
  };
}

export function deriveAlerts(devices: FleetDevice[]): DeviceAlert[] {
  return devices.flatMap((device) => {
    if (device.state === "maintenance") return [];
    const base = {
      applicationId: device.applicationId, deviceId: device.deviceId,
      displayName: device.inventory?.displayName || device.deviceId,
      site: device.inventory?.site ?? "", uplinkId: device.latestUplinkId,
      lastReceivedAt: device.lastReceivedAt,
    };
    const alerts: DeviceAlert[] = [];
    if (device.state === "overdue" || (device.state === "never_seen" && device.overdueAt && device.asOf >= device.overdueAt)) {
      alerts.push({ ...base, key: `${device.key}:overdue`, type: "overdue", severity: "warning",
        title: device.lastReceivedAt ? "Reporting overdue" : "First uplink overdue",
        detail: `No uplink within the ${device.onlineWindowSeconds}-second reporting window.`,
      });
    }
    const invalid = getSensorReadings(device.latestDecodedPayload).filter((reading) => reading.valid === false);
    if (invalid.length) {
      alerts.push({ ...base, key: `${device.key}:sensor`, type: "sensor", severity: "error",
        title: "Invalid sensor readings", detail: [...new Set(invalid.map((reading) => reading.label))].join(", "),
      });
    }
    return alerts;
  });
}
