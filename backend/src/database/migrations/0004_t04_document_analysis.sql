CREATE TYPE "public"."confidence" AS ENUM('high', 'medium', 'low');--> statement-breakpoint
CREATE TABLE "document_extractions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"document_id" uuid NOT NULL,
	"agent_name" text NOT NULL,
	"prompt_version" text NOT NULL,
	"model" text NOT NULL,
	"detected_type" text NOT NULL,
	"fields" jsonb NOT NULL,
	"overall_confidence" "confidence" NOT NULL,
	"needs_review" boolean NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"latency_ms" integer,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "analysis_consented_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_extractions_document_id_created_at_idx" ON "document_extractions" USING btree ("document_id","created_at");--> statement-breakpoint
CREATE INDEX "document_extractions_reviewed_by_user_id_idx" ON "document_extractions" USING btree ("reviewed_by_user_id");