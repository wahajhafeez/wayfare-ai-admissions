CREATE TYPE "public"."source_status" AS ENUM('active', 'change_detected', 'unreachable', 'retired');--> statement-breakpoint
CREATE TYPE "public"."source_type" AS ENUM('official_university', 'official_government', 'official_portal', 'official_scholarship', 'embassy', 'institutional', 'secondary');--> statement-breakpoint
CREATE TYPE "public"."deadline_kind" AS ENUM('application', 'documents', 'aps', 'scholarship');--> statement-breakpoint
CREATE TYPE "public"."instruction_language" AS ENUM('en', 'de', 'nl');--> statement-breakpoint
CREATE TYPE "public"."portal_type" AS ENUM('uni_assist', 'studielink', 'campus_france', 'direct');--> statement-breakpoint
CREATE TYPE "public"."program_status" AS ENUM('active', 'needs_reverification', 'retired');--> statement-breakpoint
CREATE TYPE "public"."requirement_kind" AS ENUM('degree_level', 'min_grade', 'subject_background', 'credits', 'document', 'aps', 'other');--> statement-breakpoint
CREATE TYPE "public"."tuition_period" AS ENUM('semester', 'year', 'total');--> statement-breakpoint
CREATE TABLE "sources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_url" text NOT NULL,
	"source_type" "source_type" NOT NULL,
	"publisher" text NOT NULL,
	"title" text NOT NULL,
	"confidence" "confidence" NOT NULL,
	"status" "source_status" DEFAULT 'active' NOT NULL,
	"last_verified_at" timestamp with time zone NOT NULL,
	"next_verification_due" timestamp with time zone NOT NULL,
	"effective_date" date,
	"content_hash" text,
	"verified_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sources_due_after_verified" CHECK ("sources"."next_verification_due" > "sources"."last_verified_at"),
	CONSTRAINT "sources_https_url" CHECK ("sources"."source_url" like 'https://%')
);
--> statement-breakpoint
CREATE TABLE "application_portals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" "portal_type" NOT NULL,
	"url" text NOT NULL,
	"instructions" text,
	"source_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"iso2" char(2) NOT NULL,
	"name" text NOT NULL,
	"is_active_destination" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deadlines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"program_id" uuid NOT NULL,
	"kind" "deadline_kind" NOT NULL,
	"intake_season" "intake_season" NOT NULL,
	"intake_year" smallint NOT NULL,
	"due_on" date NOT NULL,
	"applies_to" text,
	"timezone" text NOT NULL,
	"source_id" uuid NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "language_requirements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"program_id" uuid NOT NULL,
	"test" "english_test" NOT NULL,
	"min_overall" numeric(5, 1) NOT NULL,
	"min_subscores" jsonb,
	"waiver_conditions" text,
	"source_id" uuid NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "language_requirements_min_overall" CHECK ("language_requirements"."min_overall" >= 0)
);
--> statement-breakpoint
CREATE TABLE "programs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"university_id" uuid NOT NULL,
	"name" text NOT NULL,
	"degree_level" "degree_level" NOT NULL,
	"field" text NOT NULL,
	"languages_of_instruction" "instruction_language"[] NOT NULL,
	"duration_months" smallint,
	"ects" smallint,
	"tuition_amount_minor" integer,
	"tuition_currency" char(3),
	"tuition_period" "tuition_period",
	"tuition_applies_to" text,
	"intake_seasons" "intake_season"[] NOT NULL,
	"portal_id" uuid,
	"program_url" text NOT NULL,
	"status" "program_status" DEFAULT 'active' NOT NULL,
	"source_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "programs_tuition_non_negative" CHECK ("programs"."tuition_amount_minor" is null or "programs"."tuition_amount_minor" >= 0),
	CONSTRAINT "programs_languages_not_empty" CHECK (cardinality("programs"."languages_of_instruction") > 0),
	CONSTRAINT "programs_intakes_not_empty" CHECK (cardinality("programs"."intake_seasons") > 0)
);
--> statement-breakpoint
CREATE TABLE "requirements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"program_id" uuid NOT NULL,
	"kind" "requirement_kind" NOT NULL,
	"description" text NOT NULL,
	"rule" jsonb,
	"is_mandatory" boolean DEFAULT true NOT NULL,
	"source_id" uuid NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "universities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"country_id" uuid NOT NULL,
	"name" text NOT NULL,
	"city" text NOT NULL,
	"website_url" text,
	"default_portal_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sources" ADD CONSTRAINT "sources_verified_by_user_id_users_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_portals" ADD CONSTRAINT "application_portals_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "language_requirements" ADD CONSTRAINT "language_requirements_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "language_requirements" ADD CONSTRAINT "language_requirements_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programs" ADD CONSTRAINT "programs_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programs" ADD CONSTRAINT "programs_portal_id_application_portals_id_fk" FOREIGN KEY ("portal_id") REFERENCES "public"."application_portals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programs" ADD CONSTRAINT "programs_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirements" ADD CONSTRAINT "requirements_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirements" ADD CONSTRAINT "requirements_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "universities" ADD CONSTRAINT "universities_country_id_countries_id_fk" FOREIGN KEY ("country_id") REFERENCES "public"."countries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "universities" ADD CONSTRAINT "universities_default_portal_id_application_portals_id_fk" FOREIGN KEY ("default_portal_id") REFERENCES "public"."application_portals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sources_source_url_key" ON "sources" USING btree ("source_url");--> statement-breakpoint
CREATE INDEX "sources_next_verification_due_idx" ON "sources" USING btree ("next_verification_due");--> statement-breakpoint
CREATE INDEX "sources_verified_by_user_id_idx" ON "sources" USING btree ("verified_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "application_portals_name_key" ON "application_portals" USING btree ("name");--> statement-breakpoint
CREATE INDEX "application_portals_source_id_idx" ON "application_portals" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "countries_iso2_key" ON "countries" USING btree ("iso2");--> statement-breakpoint
CREATE INDEX "deadlines_program_id_due_on_idx" ON "deadlines" USING btree ("program_id","due_on");--> statement-breakpoint
CREATE INDEX "deadlines_source_id_idx" ON "deadlines" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "language_requirements_program_id_idx" ON "language_requirements" USING btree ("program_id");--> statement-breakpoint
CREATE INDEX "language_requirements_source_id_idx" ON "language_requirements" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "programs_university_id_idx" ON "programs" USING btree ("university_id");--> statement-breakpoint
CREATE INDEX "programs_portal_id_idx" ON "programs" USING btree ("portal_id");--> statement-breakpoint
CREATE INDEX "programs_source_id_idx" ON "programs" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "programs_status_degree_level_idx" ON "programs" USING btree ("status","degree_level");--> statement-breakpoint
CREATE INDEX "requirements_program_id_idx" ON "requirements" USING btree ("program_id");--> statement-breakpoint
CREATE INDEX "requirements_source_id_idx" ON "requirements" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "universities_country_id_name_key" ON "universities" USING btree ("country_id","name");--> statement-breakpoint
CREATE INDEX "universities_default_portal_id_idx" ON "universities" USING btree ("default_portal_id");--> statement-breakpoint
-- D7: Germany + Netherlands are the MVP destinations. Country names are ISO reference data, not sourced facts.
INSERT INTO "countries" ("id", "iso2", "name", "is_active_destination") VALUES
	('01a21400-0000-7000-8000-000000000de0', 'DE', 'Germany', true),
	('01a21400-0000-7000-8000-0000000000e1', 'NL', 'Netherlands', true)
ON CONFLICT ("iso2") DO NOTHING;
