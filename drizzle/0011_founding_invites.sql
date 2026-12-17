CREATE TABLE "founding_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"used_at" timestamp with time zone,
	"club_id" uuid,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "invite_code" text;--> statement-breakpoint
UPDATE "clubs" SET "invite_code" = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20) WHERE "invite_code" IS NULL;--> statement-breakpoint
ALTER TABLE "clubs" ALTER COLUMN "invite_code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "founding_codes" ADD CONSTRAINT "founding_codes_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_invite_code_unique" UNIQUE("invite_code");