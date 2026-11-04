export interface DeviceIdentity {
  applicationId: string | null;
  deviceId: string;
}

export interface InventoryConfiguration {
  id: string;
  displayName: string;
  site: string;
  owner: string;
  notes: string;
  expectedIntervalSeconds: number;
  allowedMissedIntervals: number;
  maintenance: boolean;
  registeredAt: string;
  updatedAt: string;
}

export type FleetState = "reporting" | "overdue" | "never_seen" | "maintenance";

export interface FleetDeviceInput extends DeviceIdentity {
  inventory: InventoryConfiguration | null;
  lastReceivedAt: string | null;
  lastSeen: string | null;
  totalUplinks: number;
  latestUplinkId: string | null;
  latestDecodedPayload: unknown;
  lastRssi: number | null;
  lastSnr: number | null;
  gatewayId: string | null;
}

export interface FleetDevice extends FleetDeviceInput {
  key: string;
  state: FleetState;
  onlineWindowSeconds: number;
  overdueAt: string | null;
  asOf: string;
}

export interface FleetResponse {
  items: FleetDevice[];
  total: number;
  page: number;
  pageSize: number;
  asOf: string;
  counts: Record<FleetState, number>;
  sites: string[];
}

export interface DeviceAlert extends DeviceIdentity {
  key: string;
  type: "overdue" | "sensor";
  severity: "warning" | "error";
  displayName: string;
  site: string;
  title: string;
  detail: string;
  uplinkId: string | null;
  lastReceivedAt: string | null;
}

export interface AlertResponse {
  items: DeviceAlert[];
  total: number;
  page: number;
  pageSize: number;
  asOf: string;
  counts: { overdue: number; sensor: number };
  sites: string[];
}
