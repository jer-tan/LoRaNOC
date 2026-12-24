CREATE TABLE "device_share_links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"application_id" text NOT NULL,
	"device_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "device_share_links" ADD CONSTRAINT "device_share_links_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "device_share_links_owner_device_uidx" ON "device_share_links" USING btree ("owner_id","application_id","device_id");