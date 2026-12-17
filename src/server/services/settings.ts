import "server-only";
import { cache } from "react";
import { z } from "zod";
import { db } from "@/server/db";
import { and, eq, ne } from "drizzle-orm";
import { clubs, settings } from "@/server/db/schema";
import { AppError } from "@/lib/errors";
import { zodFieldErrors } from "@/lib/validation";
import { MAX_RSVP_DEADLINE_HOURS } from "@/lib/rsvp";
import { assertCan } from "@/server/auth/guard";
import type { Actor } from "@/server/auth/types";

export const settingsSchema = z.object({
  clubName: z.string().trim().min(1, "Bitte einen Vereinsnamen angeben.").max(80),
  defaultLocation: z.string().trim().max(200),
  defaultTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Bitte eine gültige Uhrzeit angeben."),
  /** Vorschlag für neue Termine: Zu-/Absagen bis so viele Stunden vorher; "" = keine Frist. */
  defaultRsvpDeadlineHours: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= MAX_RSVP_DEADLINE_HOURS), "Bitte eine gültige Frist wählen."),
});

export type AppSettings = z.infer<typeof settingsSchema>;

const DEFAULTS: Omit<AppSettings, "clubName"> = {
  defaultLocation: "",
  defaultTime: "19:00",
  defaultRsvpDeadlineHours: "",
};

/** Einstellungen eines Clubs; der Vereinsname steht in der Tabelle `clubs`. */
export const getSettings = cache(async (clubId: string): Promise<AppSettings> => {
  const [rows, club] = await Promise.all([
    db.select().from(settings).where(and(eq(settings.clubId, clubId), ne(settings.key, "clubName"))),
    db.query.clubs.findFirst({ where: eq(clubs.id, clubId), columns: { name: true } }),
  ]);
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { ...DEFAULTS, ...map, clubName: club?.name ?? "Kegelclub" } as AppSettings;
});

export async function updateSettings(actor: Actor, raw: unknown) {
  assertCan(actor, "settings:manage");
  const parsed = settingsSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("Bitte die markierten Felder prüfen.", "VALIDATION", zodFieldErrors(parsed.error));
  const { clubName, ...rest } = parsed.data;
  await db.transaction(async (tx) => {
    await tx.update(clubs).set({ name: clubName }).where(eq(clubs.id, actor.clubId));
    for (const [key, value] of Object.entries(rest)) {
      await tx
        .insert(settings)
        .values({ clubId: actor.clubId, key, value })
        .onConflictDoUpdate({ target: [settings.clubId, settings.key], set: { value } });
    }
  });
}
