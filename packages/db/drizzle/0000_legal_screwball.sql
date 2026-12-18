CREATE TABLE "daily_metrics" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "daily_metrics_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"date" date NOT NULL,
	"network_id" text NOT NULL,
	"format" text NOT NULL,
	"estimate_revenue" numeric(14, 6),
	"estimate_impressions" integer,
	"estimate_requests" integer,
	"payable_revenue" numeric(14, 6),
	"payable_impressions" integer,
	"payable_clicks" integer,
	"payable_state" text DEFAULT 'OK' NOT NULL,
	"source_updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "raw_snapshots" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "raw_snapshots_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"connector" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"from_date" date,
	"to_date" date,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sync_runs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"connector" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean DEFAULT false NOT NULL,
	"rows_fetched" integer DEFAULT 0 NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "daily_metrics_unique" ON "daily_metrics" USING btree ("date","network_id","format");