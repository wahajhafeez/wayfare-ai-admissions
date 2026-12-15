CREATE TYPE "public"."document_status" AS ENUM('pending_upload', 'uploaded', 'rejected', 'processing', 'extracted', 'needs_review', 'failed');--> statement-breakpoint
CREATE TYPE "public"."document_type" AS ENUM('transcript', 'degree_certificate', 'provisional_certificate', 'english_test_report', 'passport', 'cv', 'recommendation_letter', 'other');--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"type" "document_type" NOT NULL,
	"status" "document_status" DEFAULT 'pending_upload' NOT NULL,
	"education_record_id" uuid,
	"test_score_id" uuid,
	"original_file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text,
	"rejection_reason" text,
	"uploaded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_education_record_id_education_records_id_fk" FOREIGN KEY ("education_record_id") REFERENCES "public"."education_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_test_score_id_test_scores_id_fk" FOREIGN KEY ("test_score_id") REFERENCES "public"."test_scores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documents_profile_id_idx" ON "documents" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "documents_education_record_id_idx" ON "documents" USING btree ("education_record_id");--> statement-breakpoint
CREATE INDEX "documents_test_score_id_idx" ON "documents" USING btree ("test_score_id");--> statement-breakpoint
CREATE UNIQUE INDEX "documents_storage_key_key" ON "documents" USING btree ("storage_key");