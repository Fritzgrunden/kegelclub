import "server-only";
import { withFeatures, type ClubFeatures } from "@/lib/club-theme";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { hasPermission, type Permission } from "@/lib/permissions";
import { ForbiddenError } from "@/lib/errors";
import { CLUB_HEADER, withClub } from "@/lib/club-routes";
import type { Club } from "@/server/db/schema";
import { getUserBySessionToken } from "@/server/services/auth";
import { getClubBySlug } from "@/server/services/clubs";
import type { SessionUser } from "./types";

/** Sitzungs-Cookie von vor der Umstellung auf mehrere Clubs – wird noch gelesen, aber nicht mehr gesetzt. */
const LEGACY_SESSION_COOKIE = "kc_session";

/** Ein Cookie pro Club: Wer in zwei Clubs ein Konto hat, bleibt in beiden angemeldet. */
export const sessionCookieName = (clubId: string) => `kc_session_${clubId}`;

/* ───────────── Club der Anfrage ───────────── */

/** Club aus der Adresse (`/<slug>/…`); die Middleware legt den Slug im Header ab. */
export const getCurrentClub = cache(async (): Promise<Club | null> => {
  const slug = (await headers()).get(CLUB_HEADER);
  if (!slug) return null;
  return getClubBySlug(slug);
});

/** Für Seiten und Actions innerhalb eines Clubs: unbekannter Club → 404. */
export async function requireClub(): Promise<Club> {
  const club = await getCurrentClub();
  if (!club) notFound();
  return club;
}

/** App-interner Pfad im aktuellen Club, z. B. "/strafen" → "/kc-kugelschaden/strafen". */
export async function clubPath(path: string) {
  const slug = (await headers()).get(CLUB_HEADER);
  return slug ? withClub(slug, path) : path;
}

/* ───────────── Sitzung ───────────── */

export async function setSessionCookie(clubId: string, token: string, expiresAt: Date) {
  const jar = await cookies();
  jar.set(sessionCookieName(clubId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  jar.delete(LEGACY_SESSION_COOKIE);
}

export async function clearSessionCookie(clubId: string) {
  const jar = await cookies();
  jar.delete(sessionCookieName(clubId));
  jar.delete(LEGACY_SESSION_COOKIE);
}

/** Sitzungs-Token für einen Club (bzw. das alte, clubunabhängige Cookie). */
export async function getSessionToken(clubId: string) {
  const jar = await cookies();
  return jar.get(sessionCookieName(clubId))?.value ?? jar.get(LEGACY_SESSION_COOKIE)?.value ?? null;
}

/** Angemeldeter Benutzer eines bestimmten Clubs – Konten anderer Clubs zählen nicht. */
/** Angemeldete Person im Club – ohne die Rechte von Funktionen, die der Club ausgeschaltet hat. */
export async function getUserForClub(club: Pick<Club, "id" | "status"> & ClubFeatures): Promise<SessionUser | null> {
  if (club.status !== "AKTIV") return null;
  const token = await getSessionToken(club.id);
  if (!token) return null;
  const user = await getUserBySessionToken(token);
  return user && user.clubId === club.id ? withFeatures(user, club) : null;
}

/** Aktueller Benutzer im Club der Adresse (pro Request gecacht). */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const club = await getCurrentClub();
  return club ? getUserForClub(club) : null;
});

/** Für Seiten: leitet ohne Login zur Anmeldung weiter. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    await requireClub();
    redirect(await clubPath("/login"));
  }
  return user;
}

/** Für Seiten: zeigt die Berechtigungsfehlerseite. */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasPermission(user, permission)) redirect(await clubPath("/kein-zugriff"));
  return user;
}

/** Für Server Actions: wirft Fehler statt Redirect. */
export async function requireActor(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new ForbiddenError("Bitte melde dich erneut an.");
  return user;
}

/** Adresse, unter der die App gerade aufgerufen wird – unabhängig von APP_URL. */
export async function getRequestOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return undefined;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Schlüssel zur Ratenbegrenzung (IP hinter Proxy/Vercel). */
export async function getClientKey() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}
