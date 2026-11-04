CREATE TABLE "device_inventory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" text DEFAULT '' NOT NULL,
	"device_id" text NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"site" text DEFAULT '' NOT NULL,
	"owner" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"expected_interval_seconds" integer DEFAULT 60 NOT NULL,
	"allowed_missed_intervals" integer DEFAULT 5 NOT NULL,
	"maintenance" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ttn_ingestion_hourly" (
	"bucket" timestamp with time zone PRIMARY KEY NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"accepted" integer DEFAULT 0 NOT NULL,
	"duplicates" integer DEFAULT 0 NOT NULL,
	"invalid" integer DEFAULT 0 NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "device_inventory_identity_uidx" ON "device_inventory" USING btree ("application_id","device_id");--> statement-breakpoint
CREATE INDEX "ttn_uplinks_application_device_received_idx" ON "ttn_uplinks" USING btree ("application_id","device_id","server_received_at" DESC NULLS LAST,"id" DESC NULLS LAST);