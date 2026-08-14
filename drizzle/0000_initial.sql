CREATE TABLE "ttn_gateway_receptions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"uplink_id" bigint NOT NULL,
	"gateway_id" text,
	"rssi" real,
	"channel_rssi" real,
	"snr" real,
	"received_at" timestamp with time zone,
	"raw_metadata" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ttn_uplinks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"deduplication_id" text NOT NULL,
	"device_id" text NOT NULL,
	"application_id" text,
	"dev_eui" text,
	"received_at" timestamp with time zone,
	"server_received_at" timestamp with time zone NOT NULL,
	"f_port" integer,
	"f_cnt" bigint,
	"frm_payload" text,
	"decoded_payload" jsonb,
	"raw_payload" jsonb NOT NULL,
	"gateway_id" text,
	"rssi" real,
	"snr" real,
	"frequency" bigint,
	"spreading_factor" integer,
	"bandwidth" integer,
	"consumed_airtime" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ttn_gateway_receptions" ADD CONSTRAINT "ttn_gateway_receptions_uplink_id_ttn_uplinks_id_fk" FOREIGN KEY ("uplink_id") REFERENCES "public"."ttn_uplinks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ttn_gateway_receptions_uplink_id_idx" ON "ttn_gateway_receptions" USING btree ("uplink_id");--> statement-breakpoint
CREATE INDEX "ttn_gateway_receptions_gateway_id_idx" ON "ttn_gateway_receptions" USING btree ("gateway_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ttn_uplinks_deduplication_id_uidx" ON "ttn_uplinks" USING btree ("deduplication_id");--> statement-breakpoint
CREATE INDEX "ttn_uplinks_device_id_idx" ON "ttn_uplinks" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "ttn_uplinks_received_at_idx" ON "ttn_uplinks" USING btree ("received_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ttn_uplinks_created_at_idx" ON "ttn_uplinks" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ttn_uplinks_device_received_idx" ON "ttn_uplinks" USING btree ("device_id","received_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ttn_uplinks_device_id_cursor_idx" ON "ttn_uplinks" USING btree ("device_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");