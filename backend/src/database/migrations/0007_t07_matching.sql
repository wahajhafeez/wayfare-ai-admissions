CREATE TABLE "shortlisted_programs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shortlisted_programs" ADD CONSTRAINT "shortlisted_programs_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shortlisted_programs" ADD CONSTRAINT "shortlisted_programs_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shortlisted_programs_profile_program_key" ON "shortlisted_programs" USING btree ("profile_id","program_id");--> statement-breakpoint
CREATE INDEX "shortlisted_programs_program_id_idx" ON "shortlisted_programs" USING btree ("program_id");