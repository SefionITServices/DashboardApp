CREATE TABLE "spend_daily" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "spend_daily_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"date" date NOT NULL,
	"app_id" text DEFAULT 'safon' NOT NULL,
	"source" text NOT NULL,
	"cost" numeric(14, 6),
	"impressions" integer,
	"clicks" integer,
	"conversions" integer,
	"users" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "daily_metrics_unique";--> statement-breakpoint
ALTER TABLE "daily_metrics" ADD COLUMN "app_id" text DEFAULT 'safon' NOT NULL;--> statement-breakpoint
ALTER TABLE "daily_metrics" ADD COLUMN "payable_requests" integer;--> statement-breakpoint
ALTER TABLE "daily_metrics" ADD COLUMN "filled_requests" integer;--> statement-breakpoint
ALTER TABLE "daily_metrics" ADD COLUMN "show_rate" numeric(10, 4);--> statement-breakpoint
CREATE UNIQUE INDEX "spend_daily_unique" ON "spend_daily" USING btree ("date","app_id","source");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_metrics_unique" ON "daily_metrics" USING btree ("date","app_id","network_id","format");