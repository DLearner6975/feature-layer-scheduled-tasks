CREATE TABLE "sync_metadata" (
	"sync_key" text PRIMARY KEY NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_reconciled_at" timestamp with time zone,
	"last_run_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_records" (
	"sync_key" text NOT NULL,
	"source_id" text NOT NULL,
	"source_updated_at" timestamp with time zone NOT NULL,
	"objectid" text,
	"trl_name" text,
	"park_name" text,
	"trl_id" integer,
	"seg_id" text,
	"feature_code" text,
	"feat_cmnt" text,
	"elev_ft" text,
	"city_jur" text,
	"zip_code" text,
	"sup_dist" text,
	"x_street" text,
	"parking" text,
	"photo" text,
	"lat" double precision,
	"lon" double precision,
	"fid" text,
	"point_x" double precision,
	"point_y" double precision,
	"object_id_2" integer,
	"global_id" text,
	"creation_date" timestamp with time zone,
	"creator" text,
	"edit_date" timestamp with time zone,
	"editor" text,
	"status" text,
	"geometry" jsonb,
	"record_hash" text NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_records_sync_key_source_id_pk" PRIMARY KEY("sync_key","source_id")
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sync_key" text NOT NULL,
	"mode" text NOT NULL,
	"status" text NOT NULL,
	"triggered_by" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"duration_ms" integer,
	"checkpoint_before" timestamp with time zone,
	"checkpoint_after" timestamp with time zone,
	"pages_fetched" integer DEFAULT 0 NOT NULL,
	"records_fetched" integer DEFAULT 0 NOT NULL,
	"records_upserted" integer DEFAULT 0 NOT NULL,
	"records_soft_deleted" integer DEFAULT 0 NOT NULL,
	"error_text" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sync_records" ADD CONSTRAINT "sync_records_sync_key_sync_metadata_sync_key_fk" FOREIGN KEY ("sync_key") REFERENCES "public"."sync_metadata"("sync_key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_sync_key_sync_metadata_sync_key_fk" FOREIGN KEY ("sync_key") REFERENCES "public"."sync_metadata"("sync_key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sync_records_sync_key_updated_idx" ON "sync_records" USING btree ("sync_key","source_updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "sync_records_sync_key_deleted_idx" ON "sync_records" USING btree ("sync_key","is_deleted","deleted_at");--> statement-breakpoint
CREATE INDEX "sync_records_sync_key_seen_run_idx" ON "sync_records" USING btree ("sync_key","last_seen_run_id");--> statement-breakpoint
CREATE INDEX "sync_runs_sync_key_started_at_idx" ON "sync_runs" USING btree ("sync_key","started_at" DESC NULLS LAST);