CREATE TYPE "public"."degree_level" AS ENUM('bachelor', 'master', 'phd');--> statement-breakpoint
CREATE TYPE "public"."division" AS ENUM('first', 'second', 'third');--> statement-breakpoint
CREATE TYPE "public"."education_level" AS ENUM('matric', 'o_level', 'hssc', 'a_level', 'diploma', 'bachelor', 'master', 'phd');--> statement-breakpoint
CREATE TYPE "public"."education_status" AS ENUM('completed', 'in_progress');--> statement-breakpoint
CREATE TYPE "public"."english_test" AS ENUM('ielts_academic', 'toefl_ibt', 'pte_academic', 'duolingo');--> statement-breakpoint
CREATE TYPE "public"."grading_scheme" AS ENUM('cgpa', 'percentage', 'marks', 'division', 'letter_grades');--> statement-breakpoint
CREATE TYPE "public"."intake_season" AS ENUM('spring', 'autumn');--> statement-breakpoint
CREATE TYPE "public"."test_status" AS ENUM('taken', 'booked', 'planned');--> statement-breakpoint
CREATE TABLE "education_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"level" "education_level" NOT NULL,
	"status" "education_status" NOT NULL,
	"institution" text NOT NULL,
	"awarding_body" text NOT NULL,
	"field_of_study" text,
	"duration_years" smallint,
	"grading_scheme" "grading_scheme" NOT NULL,
	"grade_value" numeric(9, 2),
	"grade_scale" numeric(9, 2),
	"division" "division",
	"subjects" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"completion_year" smallint NOT NULL,
	"completion_month" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "education_records_grade_within_scale" CHECK ("education_records"."grade_value" is null or "education_records"."grade_scale" is null or "education_records"."grade_value" <= "education_records"."grade_scale"),
	CONSTRAINT "education_records_completion_month_range" CHECK ("education_records"."completion_month" is null or "education_records"."completion_month" between 1 and 12)
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"nationality" char(2) DEFAULT 'PK' NOT NULL,
	"target_degree_level" "degree_level",
	"destination_countries" text[] DEFAULT '{}'::text[] NOT NULL,
	"target_intake_year" smallint,
	"target_intake_season" "intake_season",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "test_scores" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"test" "english_test" NOT NULL,
	"status" "test_status" NOT NULL,
	"overall" numeric(5, 1),
	"subscores" jsonb,
	"test_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "test_scores_overall_only_when_taken" CHECK ("test_scores"."status" = 'taken' or "test_scores"."overall" is null)
);
--> statement-breakpoint
ALTER TABLE "education_records" ADD CONSTRAINT "education_records_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_scores" ADD CONSTRAINT "test_scores_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "education_records_profile_id_idx" ON "education_records" USING btree ("profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_user_id_key" ON "profiles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "test_scores_profile_id_idx" ON "test_scores" USING btree ("profile_id");