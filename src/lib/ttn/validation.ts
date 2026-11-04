import { z } from "zod";

import { MAX_UPLINK_EXPORT_DURATION_HOURS, MAX_UPLINK_EXPORT_ROWS } from "@/lib/uplink-export";

const gatewaySchema = z
  .object({
    gateway_ids: z
      .object({
        gateway_id: z.string().trim().min(1).max(255).optional(),
      })
      .loose()
      .optional(),
    rssi: z.number().finite().optional(),
    channel_rssi: z.number().finite().optional(),
    snr: z.number().finite().optional(),
    received_at: z.iso.datetime({ offset: true }).optional(),
  })
  .loose();

export const ttnUplinkSchema = z
  .object({
    end_device_ids: z
      .object({
        device_id: z.string().trim().min(1).max(255),
        application_ids: z
          .object({
            application_id: z.string().trim().min(1).max(255).optional(),
          })
          .loose()
          .optional(),
        dev_eui: z.string().trim().min(1).max(64).optional(),
        join_eui: z.string().trim().min(1).max(64).optional(),
      })
      .loose(),
    correlation_ids: z.array(z.string().min(1).max(1024)).max(100).optional(),
    received_at: z.iso.datetime({ offset: true }).optional(),
    uplink_message: z
      .object({
        f_port: z.number().int().min(0).max(255).optional(),
        f_cnt: z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)]).optional(),
        frm_payload: z.string().max(1_000_000).optional(),
        decoded_payload: z.unknown().optional(),
        rx_metadata: z.array(gatewaySchema).max(1000).optional(),
        settings: z.record(z.string(), z.unknown()).optional(),
        consumed_airtime: z.string().max(128).optional(),
      })
      .loose(),
  })
  .loose();

export type ValidatedTTNUplink = z.infer<typeof ttnUplinkSchema>;

export const uplinkListQuerySchema = z
  .object({
    deviceId: z.string().trim().min(1).max(255).optional(),
    applicationId: z.string().trim().max(255).optional(),
    search: z.string().trim().max(255).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    afterId: z.string().regex(/^\d+$/).transform(BigInt).optional(),
    beforeId: z.string().regex(/^\d+$/).transform(BigInt).optional(),
  })
  .refine((value) => !(value.afterId && value.beforeId), {
    message: "afterId and beforeId cannot be combined",
  });

const uplinkExportFilters = {
  deviceId: z.string().trim().min(1).max(255).optional(),
  applicationId: z.string().trim().max(255).optional(),
  search: z.string().trim().max(255).optional(),
};

export const uplinkExportQuerySchema = z.discriminatedUnion("mode", [
  z.object({
    ...uplinkExportFilters,
    mode: z.literal("duration"),
    durationHours: z.coerce.number().int().min(1).max(MAX_UPLINK_EXPORT_DURATION_HOURS),
    count: z.never().optional(),
  }).strict(),
  z.object({
    ...uplinkExportFilters,
    mode: z.literal("count"),
    count: z.coerce.number().int().min(1).max(MAX_UPLINK_EXPORT_ROWS),
    durationHours: z.never().optional(),
  }).strict(),
]);

export const uplinkIdSchema = z.string().regex(/^\d+$/).transform(BigInt);
export const deviceIdSchema = z.string().trim().min(1).max(255);
export const deviceListQuerySchema = z.object({
  search: z.string().trim().max(255).default(""),
});
