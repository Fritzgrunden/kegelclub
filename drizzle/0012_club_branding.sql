ALTER TABLE "clubs" ADD COLUMN "accent_color" text DEFAULT 'messing' NOT NULL;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "logo" jsonb;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "cash_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "stats_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "events_enabled" boolean DEFAULT true NOT NULL;