import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth-schema";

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
    index("ttn_uplinks_application_device_received_idx").on(table.applicationId, table.deviceId, table.serverReceivedAt.desc(), table.id.desc()),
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

export const deviceInventory = pgTable("device_inventory", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicationId: text("application_id").notNull().default(""),
  deviceId: text("device_id").notNull(),
  displayName: text("display_name").notNull().default(""),
  site: text("site").notNull().default(""),
  owner: text("owner").notNull().default(""),
  notes: text("notes").notNull().default(""),
  expectedIntervalSeconds: integer("expected_interval_seconds").notNull().default(60),
  allowedMissedIntervals: integer("allowed_missed_intervals").notNull().default(5),
  maintenance: boolean("maintenance").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [uniqueIndex("device_inventory_identity_uidx").on(table.applicationId, table.deviceId)]);

export const deviceShareLinks = pgTable("device_share_links", {
  tokenHash: text("token_hash").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  applicationId: text("application_id").notNull(),
  deviceId: text("device_id").notNull(),
}, (table) => [uniqueIndex("device_share_links_owner_device_uidx").on(table.ownerId, table.applicationId, table.deviceId)]);

export const ttnIngestionHourly = pgTable("ttn_ingestion_hourly", {
  bucket: timestamp("bucket", { withTimezone: true, mode: "date" }).primaryKey(),
  observedAt: timestamp("observed_at", { withTimezone: true, mode: "date" }).notNull(),
  accepted: integer("accepted").notNull().default(0),
  duplicates: integer("duplicates").notNull().default(0),
  invalid: integer("invalid").notNull().default(0),
  failures: integer("failures").notNull().default(0),
});
