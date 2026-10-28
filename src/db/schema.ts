import {
  bigint,
  bigserial,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const ttnUplinks = pgTable(
  "ttn_uplinks",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),
    deduplicationId: text("deduplication_id").notNull(),
    deviceId: text("device_id").notNull(),
    applicationId: text("application_id"),
    devEui: text("dev_eui"),
    receivedAt: timestamp("received_at", { withTimezone: true, mode: "date" }),
    serverReceivedAt: timestamp("server_received_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    fPort: integer("f_port"),
    fCnt: bigint("f_cnt", { mode: "bigint" }),
    frmPayload: text("frm_payload"),
    decodedPayload: jsonb("decoded_payload").$type<unknown>(),
    rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().notNull(),
    gatewayId: text("gateway_id"),
    rssi: real("rssi"),
    snr: real("snr"),
    frequency: bigint("frequency", { mode: "bigint" }),
    spreadingFactor: integer("spreading_factor"),
    bandwidth: integer("bandwidth"),
    consumedAirtime: text("consumed_airtime"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("ttn_uplinks_deduplication_id_uidx").on(table.deduplicationId),
    index("ttn_uplinks_device_id_idx").on(table.deviceId),
    index("ttn_uplinks_received_at_idx").on(table.receivedAt.desc()),
    index("ttn_uplinks_created_at_idx").on(table.createdAt.desc()),
    index("ttn_uplinks_device_received_idx").on(table.deviceId, table.receivedAt.desc()),
    index("ttn_uplinks_device_id_cursor_idx").on(table.deviceId, table.id.desc()),
    index("ttn_uplinks_device_server_received_idx").on(
      table.deviceId,
      table.serverReceivedAt.desc(),
      table.id.desc(),
    ),
  ],
);

export const ttnGatewayReceptions = pgTable(
  "ttn_gateway_receptions",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),
    uplinkId: bigint("uplink_id", { mode: "bigint" })
      .notNull()
      .references(() => ttnUplinks.id, { onDelete: "cascade" }),
    receptionIndex: integer("reception_index").notNull(),
    gatewayId: text("gateway_id"),
    rssi: real("rssi"),
    channelRssi: real("channel_rssi"),
    snr: real("snr"),
    receivedAt: timestamp("received_at", { withTimezone: true, mode: "date" }),
    rawMetadata: jsonb("raw_metadata").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ttn_gateway_receptions_uplink_id_idx").on(table.uplinkId),
    index("ttn_gateway_receptions_gateway_id_idx").on(table.gatewayId),
    uniqueIndex("ttn_gateway_receptions_uplink_position_uidx").on(
      table.uplinkId,
      table.receptionIndex,
    ),
  ],
);
