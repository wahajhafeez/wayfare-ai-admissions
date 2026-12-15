CREATE TYPE "public"."conflict_status" AS ENUM('open', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."fact_entity_type" AS ENUM('source', 'application_portal', 'program', 'requirement', 'language_requirement', 'deadline');--> statement-breakpoint
CREATE TYPE "public"."verification_action" AS ENUM('created', 'updated', 'retired', 'verified', 'baseline_recorded', 'change_detected', 'check_failed', 'unreachable', 'conflict_flagged', 'conflict_resolved');--> statement-breakpoint
CREATE TYPE "public"."verification_actor_type" AS ENUM('user', 'job');--> statement-breakpoint
CREATE TABLE "fact_conflicts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_type" "fact_entity_type" NOT NULL,
	"entity_id" uuid NOT NULL,
	"program_id" uuid,
	"field" text NOT NULL,
	"source_a_id" uuid NOT NULL,
	"value_a" text NOT NULL,
	"source_b_id" uuid NOT NULL,
	"value_b" text NOT NULL,
	"status" "conflict_status" DEFAULT 'open' NOT NULL,
	"note" text,
	"flagged_by_user_id" uuid,
	"resolved_by_user_id" uuid,
	"resolution_note" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fact_conflicts_not_a_source" CHECK ("fact_conflicts"."entity_type" <> 'source'),
	CONSTRAINT "fact_conflicts_two_sources" CHECK ("fact_conflicts"."source_a_id" <> "fact_conflicts"."source_b_id"),
	CONSTRAINT "fact_conflicts_resolution_note" CHECK ("fact_conflicts"."status" = 'open' or ("fact_conflicts"."resolution_note" is not null and "fact_conflicts"."resolved_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "verification_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" uuid,
	"entity_type" "fact_entity_type" NOT NULL,
	"entity_id" uuid NOT NULL,
	"action" "verification_action" NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb,
	"actor_type" "verification_actor_type" NOT NULL,
	"actor_user_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "last_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "check_failures" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "fact_conflicts" ADD CONSTRAINT "fact_conflicts_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_conflicts" ADD CONSTRAINT "fact_conflicts_source_a_id_sources_id_fk" FOREIGN KEY ("source_a_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_conflicts" ADD CONSTRAINT "fact_conflicts_source_b_id_sources_id_fk" FOREIGN KEY ("source_b_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_conflicts" ADD CONSTRAINT "fact_conflicts_flagged_by_user_id_users_id_fk" FOREIGN KEY ("flagged_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_conflicts" ADD CONSTRAINT "fact_conflicts_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_logs" ADD CONSTRAINT "verification_logs_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_logs" ADD CONSTRAINT "verification_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fact_conflicts_open_entity_idx" ON "fact_conflicts" USING btree ("entity_type","entity_id") WHERE "fact_conflicts"."status" = 'open';--> statement-breakpoint
CREATE INDEX "fact_conflicts_program_id_idx" ON "fact_conflicts" USING btree ("program_id");--> statement-breakpoint
CREATE INDEX "fact_conflicts_source_a_id_idx" ON "fact_conflicts" USING btree ("source_a_id");--> statement-breakpoint
CREATE INDEX "fact_conflicts_source_b_id_idx" ON "fact_conflicts" USING btree ("source_b_id");--> statement-breakpoint
CREATE INDEX "fact_conflicts_flagged_by_user_id_idx" ON "fact_conflicts" USING btree ("flagged_by_user_id");--> statement-breakpoint
CREATE INDEX "fact_conflicts_resolved_by_user_id_idx" ON "fact_conflicts" USING btree ("resolved_by_user_id");--> statement-breakpoint
CREATE INDEX "verification_logs_entity_idx" ON "verification_logs" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "verification_logs_source_id_created_at_idx" ON "verification_logs" USING btree ("source_id","created_at");--> statement-breakpoint
CREATE INDEX "verification_logs_actor_user_id_idx" ON "verification_logs" USING btree ("actor_user_id");--> statement-breakpoint
-- verification_logs is append-only (docs/DATABASE_SCHEMA.md "Integrity rules"): history can't be edited or erased.
CREATE OR REPLACE FUNCTION "verification_logs_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'verification_logs is append-only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "verification_logs_no_update_or_delete" BEFORE UPDATE OR DELETE ON "verification_logs" FOR EACH ROW EXECUTE FUNCTION "verification_logs_append_only"();
