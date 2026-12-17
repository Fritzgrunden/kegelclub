-- Mehrere Clubs: Jede Tabelle mit Club-Daten bekommt club_id. Alle bisherigen Daten gehören
-- zu Club Nr. 1 „KC Kugelschaden“ (Link /kc-kugelschaden).
CREATE TYPE "public"."club_status" AS ENUM('AKTIV', 'GESPERRT');--> statement-breakpoint
CREATE TABLE "clubs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"status" "club_status" DEFAULT 'AKTIV' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clubs_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
-- Club Nr. 1 anlegen; der Name kommt aus den bisherigen Vereinseinstellungen.
INSERT INTO "clubs" ("slug", "name")
VALUES ('kc-kugelschaden', coalesce((SELECT nullif(trim("value"), '') FROM "settings" WHERE "key" = 'clubName'), 'KC Kugelschaden'));
--> statement-breakpoint
DELETE FROM "settings" WHERE "key" = 'clubName';--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_email_unique";--> statement-breakpoint
ALTER TABLE "user_roles" DROP CONSTRAINT "user_roles_role_roles_key_fk";--> statement-breakpoint
DROP INDEX "cash_entries_date_idx";--> statement-breakpoint
DROP INDEX "events_starts_at_idx";--> statement-breakpoint
ALTER TABLE "roles" DROP CONSTRAINT "roles_pkey";--> statement-breakpoint
ALTER TABLE "settings" DROP CONSTRAINT "settings_pkey";--> statement-breakpoint
ALTER TABLE "cash_entries" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "event_series" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "images" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "penalties" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "penalty_types" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "user_roles" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "club_id" uuid;--> statement-breakpoint
UPDATE "cash_entries" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
UPDATE "event_series" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
UPDATE "events" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
UPDATE "images" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
UPDATE "penalties" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
UPDATE "penalty_types" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
UPDATE "roles" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
UPDATE "settings" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
UPDATE "user_roles" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
UPDATE "users" SET "club_id" = (SELECT "id" FROM "clubs" WHERE "slug" = 'kc-kugelschaden');--> statement-breakpoint
ALTER TABLE "cash_entries" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "event_series" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "images" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "penalties" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "penalty_types" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "user_roles" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "club_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_club_id_key_pk" PRIMARY KEY("club_id","key");--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_club_id_key_pk" PRIMARY KEY("club_id","key");--> statement-breakpoint
ALTER TABLE "cash_entries" ADD CONSTRAINT "cash_entries_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_series" ADD CONSTRAINT "event_series_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "penalties" ADD CONSTRAINT "penalties_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "penalty_types" ADD CONSTRAINT "penalty_types_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_club_role_fk" FOREIGN KEY ("club_id","role") REFERENCES "public"."roles"("club_id","key") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_entries_club_date_idx" ON "cash_entries" USING btree ("club_id","date");--> statement-breakpoint
CREATE INDEX "events_club_starts_at_idx" ON "events" USING btree ("club_id","starts_at");--> statement-breakpoint
CREATE INDEX "penalties_club_idx" ON "penalties" USING btree ("club_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_club_email_idx" ON "users" USING btree ("club_id","email");
