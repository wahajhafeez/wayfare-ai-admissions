CREATE TYPE "public"."attestation_authority" AS ENUM('university', 'hec', 'ibcc', 'mofa', 'embassy', 'translator', 'notary');--> statement-breakpoint
CREATE TYPE "public"."task_kind" AS ENUM('profile', 'english_test', 'attestation', 'documents', 'application');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('todo', 'in_progress', 'done', 'blocked');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'paid', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."product" AS ENUM('one_time_assessment');--> statement-breakpoint
ALTER TYPE "public"."fact_entity_type" ADD VALUE 'attestation_step';--> statement-breakpoint
CREATE TABLE "attestation_rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"step_id" uuid NOT NULL,
	"conditions" jsonb NOT NULL,
	"sequence" smallint NOT NULL,
	"depends_on_step_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"active_from" date,
	"active_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attestation_steps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"authority" "attestation_authority" NOT NULL,
	"title" text NOT NULL,
	"why" text NOT NULL,
	"required_documents" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"official_url" text,
	"processing_days_min" smallint,
	"processing_days_max" smallint,
	"fee_note" text,
	"source_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roadmap_tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"roadmap_id" uuid NOT NULL,
	"key" text NOT NULL,
	"kind" "task_kind" NOT NULL,
	"title" text NOT NULL,
	"why" text NOT NULL,
	"week_index" smallint NOT NULL,
	"due_on" date,
	"status" "task_status" DEFAULT 'todo' NOT NULL,
	"program_id" uuid,
	"source_id" uuid,
	"depends_on_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"at_risk" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roadmap_tasks_week_positive" CHECK ("roadmap_tasks"."week_index" >= 1)
);
--> statement-breakpoint
CREATE TABLE "roadmaps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"anchor_deadline" date,
	"generated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entitlements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"product" "product" NOT NULL,
	"payment_id" uuid,
	"granted_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"product" "product" NOT NULL,
	"provider" text NOT NULL,
	"provider_ref" text,
	"amount_minor" integer NOT NULL,
	"currency" char(3) NOT NULL,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"idempotency_key" text NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attestation_rules" ADD CONSTRAINT "attestation_rules_step_id_attestation_steps_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."attestation_steps"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attestation_steps" ADD CONSTRAINT "attestation_steps_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roadmap_tasks" ADD CONSTRAINT "roadmap_tasks_roadmap_id_roadmaps_id_fk" FOREIGN KEY ("roadmap_id") REFERENCES "public"."roadmaps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roadmap_tasks" ADD CONSTRAINT "roadmap_tasks_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roadmap_tasks" ADD CONSTRAINT "roadmap_tasks_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roadmaps" ADD CONSTRAINT "roadmaps_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attestation_rules_step_id_idx" ON "attestation_rules" USING btree ("step_id");--> statement-breakpoint
CREATE INDEX "attestation_steps_source_id_idx" ON "attestation_steps" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "roadmap_tasks_roadmap_key_key" ON "roadmap_tasks" USING btree ("roadmap_id","key");--> statement-breakpoint
CREATE INDEX "roadmap_tasks_program_id_idx" ON "roadmap_tasks" USING btree ("program_id");--> statement-breakpoint
CREATE INDEX "roadmap_tasks_source_id_idx" ON "roadmap_tasks" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "roadmaps_profile_id_key" ON "roadmaps" USING btree ("profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "entitlements_user_product_key" ON "entitlements" USING btree ("user_id","product");--> statement-breakpoint
CREATE INDEX "entitlements_payment_id_idx" ON "entitlements" USING btree ("payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_provider_ref_key" ON "payments" USING btree ("provider","provider_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_user_idempotency_key" ON "payments" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "payments_user_id_idx" ON "payments" USING btree ("user_id");