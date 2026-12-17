import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { clubs, roles, type Club } from "@/server/db/schema";
import { AppError } from "@/lib/errors";
import { isValidClubSlug } from "@/lib/club-routes";
import { ADMIN_ROLE, MEMBER_ROLE, type Permission } from "@/lib/permissions";

export const getClubBySlug = cache(async (slug: string): Promise<Club | null> => {
  const club = await db.query.clubs.findFirst({ where: eq(clubs.slug, slug) });
  return club ?? null;
});

export async function getClubById(id: string): Promise<Club | null> {
  const club = await db.query.clubs.findFirst({ where: eq(clubs.id, id) });
  return club ?? null;
}

/** Rollen, mit denen jeder neue Club startet. Der Club kann sie danach selbst anpassen. */
export const DEFAULT_ROLES: { key: string; name: string; description: string; permissions: Permission[]; isSystem: boolean }[] = [
  {
    key: MEMBER_ROLE,
    name: "Mitglied",
    description: "Basisrechte – gelten für alle.",
    permissions: ["profile:edit-own", "members:view", "events:view", "events:rsvp", "stats:view", "penalties:view-own", "cash:view"],
    isSystem: true,
  },
  {
    key: "KASSENWART",
    name: "Kassenwart",
    description: "Strafen, Strafkatalog und Kasse verwalten.",
    permissions: ["penalties:view-all", "penalties:manage", "penalty-catalog:manage", "cash:manage"],
    isSystem: false,
  },
  {
    key: ADMIN_ROLE,
    name: "Admin",
    description: "Mitglieder, Rollen, Termine und Einstellungen verwalten.",
    permissions: ["members:manage", "roles:assign", "roles:manage", "events:manage", "settings:manage", "penalties:view-all"],
    isSystem: true,
  },
];

/** Legt einen Club samt Standardrollen an. Gibt die ID zurück. */
export async function createClub(input: { slug: string; name: string }): Promise<string> {
  const slug = input.slug.trim().toLowerCase();
  const name = input.name.trim();
  if (!isValidClubSlug(slug)) {
    throw new AppError("Bitte einen gültigen Link-Namen wählen (3–40 Zeichen: a–z, 0–9, Bindestrich).", "VALIDATION", { slug: "Ungültiger Link-Name." });
  }
  if (!name || name.length > 80) throw new AppError("Bitte einen Vereinsnamen angeben.", "VALIDATION", { name: "Bitte angeben." });
  if (await getClubBySlug(slug)) throw new AppError("Diesen Link gibt es schon.", "CONFLICT", { slug: "Bereits vergeben." });

  return db.transaction(async (tx) => {
    const [club] = await tx.insert(clubs).values({ slug, name }).returning({ id: clubs.id });
    await tx.insert(roles).values(DEFAULT_ROLES.map((r, i) => ({ ...r, clubId: club.id, sortOrder: i })));
    return club.id;
  });
}
