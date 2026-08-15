export interface UplinkListItem {
  id: string;
  deviceId: string;
  applicationId: string | null;
  receivedAt: string;
  serverReceivedAt: string;
  gatewayId: string | null;
  fCnt: string | null;
  fPort: number | null;
  rssi: number | null;
  snr: number | null;
  decodedPayload: unknown;
}

export interface UplinkListResponse {
  items: UplinkListItem[];
  hasMore: boolean;
  nextAfterId: string | null;
  nextBeforeId: string | null;
}

export interface GatewayReceptionResponse {
  id: string;
  gatewayId: string | null;
  rssi: number | null;
  channelRssi: number | null;
  snr: number | null;
  receivedAt: string | null;
  rawMetadata: unknown;
}

export interface UplinkDetailResponse extends UplinkListItem {
  devEui: string | null;
  frmPayload: string | null;
  rawPayload: unknown;
  frequency: string | null;
  spreadingFactor: number | null;
  bandwidth: number | null;
  consumedAirtime: string | null;
  createdAt: string;
  gatewayReceptions: GatewayReceptionResponse[];
}

export interface DeviceSummary {
  deviceId: string;
  applicationId: string | null;
  lastSeen: string;
  totalUplinks: number;
  lastRssi: number | null;
  lastSnr: number | null;
  gatewayId: string | null;
}

export interface DeviceDetail extends DeviceSummary {
  devEui: string | null;
  lastRequestAt: string;
  statusCheckedAt: string;
  latestDecodedPayload: unknown;
  latestUplinkId: string;
  recentGatewayReceptions: GatewayReceptionResponse[];
}

export interface StatsResponse {
  totalUplinks: number;
  deviceCount: number;
  lastUplinkAt: string | null;
  recentGateway: string | null;
}
