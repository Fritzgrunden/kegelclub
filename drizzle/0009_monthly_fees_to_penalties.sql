-- Monatsbeiträge werden ab jetzt als Strafe „Monatsbeitrag“ aus dem Strafkatalog vergeben.
-- 1. Katalogeintrag anlegen (falls noch keiner so heißt). Betrag = bisheriger Standardbeitrag,
--    sonst der zuletzt angelegte Beitrag. Ganz oben im Katalog einsortiert.
INSERT INTO "penalty_types" ("name", "description", "amount_cents", "active", "sort_order")
SELECT
	'Monatsbeitrag',
	'Beitrag für einen Monat',
	coalesce(
		nullif((SELECT "value" FROM "settings" WHERE "key" = 'duesDefaultCents'), '')::int,
		(SELECT "amount_cents" FROM "dues" ORDER BY "month" DESC, "created_at" DESC LIMIT 1),
		0
	),
	true,
	coalesce((SELECT min("sort_order") FROM "penalty_types"), 1) - 1
WHERE NOT EXISTS (SELECT 1 FROM "penalty_types" WHERE lower("name") = 'monatsbeitrag');
--> statement-breakpoint
-- 2. Bisherige Beiträge als Strafen übernehmen – Betrag, Monat und Bezahlt-Status bleiben erhalten.
INSERT INTO "penalties" ("user_id", "penalty_type_id", "amount_cents", "quantity", "credit_cents", "date", "comment", "paid_at", "created_by_id", "created_at", "updated_at")
SELECT
	d."user_id",
	(SELECT "id" FROM "penalty_types" WHERE lower("name") = 'monatsbeitrag' ORDER BY "created_at" LIMIT 1),
	d."amount_cents",
	1,
	0,
	d."month",
	'Beitrag ' || to_char(d."month", 'MM/YYYY'),
	d."paid_at",
	d."created_by_id",
	d."created_at",
	d."updated_at"
FROM "dues" d;
--> statement-breakpoint
-- 3. Beitragsrechte und -einstellung entfernen
UPDATE "roles" SET "permissions" = array_remove(array_remove(array_remove("permissions", 'dues:view-own'), 'dues:view-all'), 'dues:manage');
--> statement-breakpoint
DELETE FROM "settings" WHERE "key" = 'duesDefaultCents';
--> statement-breakpoint
DROP TABLE "dues" CASCADE;--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "dues_cents";
