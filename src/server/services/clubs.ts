import "server-only";
import { cache } from "react";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { clubs, foundingCodes, images, newSecretCode, penaltyTypes, profiles, roles, userRoles, users, type Club, type ClubLogo } from "@/server/db/schema";
import { isAccentColor } from "@/lib/club-theme";
import { storeImage } from "./images";
import { AppError } from "@/lib/errors";
import { isValidClubSlug } from "@/lib/club-routes";
import { ADMIN_ROLE, MEMBER_ROLE, type Permission } from "@/lib/permissions";
import { assertCan } from "@/server/auth/guard";
import { registerSchema, zodFieldErrors } from "@/lib/validation";
import { hashPassword } from "@/server/auth/crypto";
import { consumeRateLimit } from "@/server/auth/rate-limit";
import type { Actor } from "@/server/auth/types";
import { createSession } from "./auth";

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

/** Strafkatalog, mit dem ein neu gegründeter Club startet. Der Kassenwart passt ihn danach an. */
export const PENALTY_TEMPLATE: { name: string; amountCents: number; description?: string }[] = [
  { name: "Monatsbeitrag", amountCents: 1000, description: "Beitrag für einen Monat" },
  { name: "Pudel", amountCents: 50, description: "Kugel in der Rinne" },
  { name: "Zu spät gekommen", amountCents: 200 },
  { name: "Unentschuldigt gefehlt", amountCents: 500, description: "Keine Absage bis zum Vortag" },
  { name: "Handy auf der Bahn", amountCents: 100 },
  { name: "Kugel fallen gelassen", amountCents: 50 },
  { name: "Falsche Bahn", amountCents: 100, description: "Auf die Nachbarbahn geworfen" },
];

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function validateClub(input: { slug: string; name: string }) {
  const slug = input.slug.trim().toLowerCase();
  const name = input.name.trim();
  if (!isValidClubSlug(slug)) {
    throw new AppError("Bitte einen gültigen Link-Namen wählen (3–40 Zeichen: a–z, 0–9, Bindestrich).", "VALIDATION", { slug: "Nur a–z, 0–9 und Bindestrich, 3–40 Zeichen." });
  }
  if (!name || name.length > 80) throw new AppError("Bitte einen Vereinsnamen angeben.", "VALIDATION", { name: "Bitte angeben." });
  return { slug, name };
}

async function insertClub(tx: Tx, input: { slug: string; name: string }, withCatalog: boolean) {
  const [club] = await tx.insert(clubs).values(input).returning({ id: clubs.id });
  await tx.insert(roles).values(DEFAULT_ROLES.map((r, i) => ({ ...r, clubId: club.id, sortOrder: i })));
  if (withCatalog) {
    await tx.insert(penaltyTypes).values(PENALTY_TEMPLATE.map((t, i) => ({ ...t, clubId: club.id, sortOrder: i })));
  }
  return club.id;
}

/** Legt einen Club samt Standardrollen an (Demo-Daten, Tests). Gibt die ID zurück. */
export async function createClub(input: { slug: string; name: string }, opts: { withCatalog?: boolean } = {}): Promise<string> {
  const club = validateClub(input);
  if (await getClubBySlug(club.slug)) throw new AppError("Diesen Link gibt es schon.", "CONFLICT", { slug: "Bereits vergeben." });
  return db.transaction((tx) => insertClub(tx, club, opts.withCatalog ?? false));
}

/* ───────────── Gründen ───────────── */

const FOUND_LIMIT = { attempts: 5, windowMs: 60 * 60 * 1000 };

/** Erzeugt einen Gründungslink-Code (für das Skript von Fritz). */
export async function createFoundingCode(note?: string) {
  const code = newSecretCode();
  await db.insert(foundingCodes).values({ code, note: note?.trim() || null });
  return code;
}

/** Gültig = vorhanden, noch nicht benutzt, nicht widerrufen. */
export async function isFoundingCodeUsable(code: string | null | undefined) {
  if (!code) return false;
  const row = await db.query.foundingCodes.findFirst({
    where: and(eq(foundingCodes.code, code), isNull(foundingCodes.usedAt), isNull(foundingCodes.revokedAt)),
    columns: { code: true },
  });
  return Boolean(row);
}

/**
 * Gründet einen Club über einen Gründungslink: Club, Rollen, Strafkatalog-Vorlage und die erste
 * Admin-Person (sofort freigeschaltet). Der Code ist danach verbraucht. Gibt eine Sitzung zurück.
 */
export async function foundClub(code: string, raw: Record<string, unknown>, clientKey = "unknown") {
  if (!(await consumeRateLimit(`found:${clientKey}`, FOUND_LIMIT.attempts, FOUND_LIMIT.windowMs))) {
    throw new AppError("Zu viele Versuche. Bitte später erneut versuchen.", "RATE_LIMIT");
  }
  if (!(await isFoundingCodeUsable(code))) {
    throw new AppError("Dieser Gründungslink ist ungültig oder wurde schon benutzt.", "FORBIDDEN");
  }
  let clubInput: { slug: string; name: string } | null = null;
  const errors: Record<string, string> = {};
  try {
    clubInput = validateClub({ slug: String(raw.clubSlug ?? ""), name: String(raw.clubName ?? "") });
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    for (const [k, v] of Object.entries(e.fieldErrors ?? {})) errors[k === "slug" ? "clubSlug" : "clubName"] = v;
  }
  const person = registerSchema.safeParse(raw);
  if (!person.success) Object.assign(errors, zodFieldErrors(person.error));
  if (!clubInput || !person.success) throw new AppError("Bitte die markierten Felder prüfen.", "VALIDATION", errors);

  if (await getClubBySlug(clubInput.slug)) {
    throw new AppError("Diesen Link gibt es schon.", "CONFLICT", { clubSlug: "Bereits vergeben – bitte einen anderen wählen." });
  }
  const p = person.data;
  const passwordHash = await hashPassword(p.password);
  const input = clubInput;

  const { clubId, userId } = await db.transaction(async (tx) => {
    // Code im selben Schritt verbrauchen – zweimal gleichzeitig absenden gründet nur einen Club.
    const used = await tx
      .update(foundingCodes)
      .set({ usedAt: new Date() })
      .where(and(eq(foundingCodes.code, code), isNull(foundingCodes.usedAt), isNull(foundingCodes.revokedAt)))
      .returning({ code: foundingCodes.code });
    if (used.length === 0) throw new AppError("Dieser Gründungslink ist ungültig oder wurde schon benutzt.", "FORBIDDEN");

    const clubId = await insertClub(tx, input, true);
    await tx.update(foundingCodes).set({ clubId }).where(eq(foundingCodes.code, code));
    const [user] = await tx.insert(users).values({ clubId, email: p.email, passwordHash, status: "AKTIV" }).returning({ id: users.id });
    await tx.insert(profiles).values({ userId: user.id, firstName: p.firstName, lastName: p.lastName, nickname: p.nickname, birthday: p.birthday, phone: p.phone });
    await tx.insert(userRoles).values([MEMBER_ROLE, "KASSENWART", ADMIN_ROLE].map((role) => ({ userId: user.id, clubId, role })));
    return { clubId, userId: user.id };
  });

  const session = await createSession(userId);
  return { clubId, slug: input.slug, ...session };
}

/* ───────────── Einladungslink ───────────── */

/** Neuer Einladungscode – der bisherige Link funktioniert danach nicht mehr. */
export async function regenerateInviteCode(actor: Actor) {
  assertCan(actor, "members:manage");
  const code = newSecretCode();
  await db.update(clubs).set({ inviteCode: code }).where(eq(clubs.id, actor.clubId));
  return code;
}

/* ───────────── Aussehen & Funktionen ───────────── */

export interface ClubAppearanceInput {
  accentColor: string;
  cashEnabled: boolean;
  statsEnabled: boolean;
  eventsEnabled: boolean;
}

export async function updateClubAppearance(actor: Actor, input: ClubAppearanceInput) {
  assertCan(actor, "settings:manage");
  if (!isAccentColor(input.accentColor)) throw new AppError("Bitte eine Farbe aus der Auswahl wählen.", "VALIDATION", { accentColor: "Ungültige Farbe." });
  await db
    .update(clubs)
    .set({ accentColor: input.accentColor, cashEnabled: input.cashEnabled, statsEnabled: input.statsEnabled, eventsEnabled: input.eventsEnabled })
    .where(eq(clubs.id, actor.clubId));
}

async function deleteLogoImages(clubId: string, logo: ClubLogo | null) {
  if (!logo) return;
  await db.delete(images).where(and(eq(images.clubId, clubId), inArray(images.id, [logo.large, logo.small, logo.maskable])));
}

/** Neues Logo: drei im Browser vorbereitete Größen (512, 192, 512 mit Rand). */
export async function setClubLogo(actor: Actor & { id: string }, files: { large: File; small: File; maskable: File }) {
  assertCan(actor, "settings:manage");
  const before = await getClubById(actor.clubId);
  const stored: string[] = [];
  try {
    for (const f of [files.large, files.small, files.maskable]) stored.push(await storeImage(f, actor));
  } catch (e) {
    // Halb hochgeladene Logos nicht liegen lassen
    if (stored.length) await db.delete(images).where(inArray(images.id, stored));
    throw e;
  }
  const logo: ClubLogo = { large: stored[0], small: stored[1], maskable: stored[2] };
  await db.update(clubs).set({ logo }).where(eq(clubs.id, actor.clubId));
  await deleteLogoImages(actor.clubId, before?.logo ?? null);
}

export async function removeClubLogo(actor: Actor) {
  assertCan(actor, "settings:manage");
  const before = await getClubById(actor.clubId);
  await db.update(clubs).set({ logo: null }).where(eq(clubs.id, actor.clubId));
  await deleteLogoImages(actor.clubId, before?.logo ?? null);
}
