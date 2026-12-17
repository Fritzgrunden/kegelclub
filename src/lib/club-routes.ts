/*
 * Adressen mit mehreren Clubs: Jeder Club liegt unter `/<slug>/…`. Diese Datei läuft auch in der
 * Middleware (Edge) und darf deshalb keine Datenbank- oder Node-Module importieren.
 */

/** Header, in dem die Middleware den Club der Anfrage an Server-Code weiterreicht. */
export const CLUB_HEADER = "x-club-slug";

/** Club, auf den alte Adressen (vor mehreren Clubs) und die Startseite weiterleiten. */
export const DEFAULT_CLUB_SLUG = process.env.DEFAULT_CLUB_SLUG || "kc-kugelschaden";

/** Seiten von vor der Umstellung – leiten auf denselben Pfad im Standard-Club weiter. */
export const LEGACY_ROUTES = [
  "login",
  "registrieren",
  "passwort-vergessen",
  "passwort-zuruecksetzen",
  "beitraege",
  "events",
  "kalender",
  "kegelabende",
  "kein-zugriff",
  "mehr",
  "mitglieder",
  "profil",
  "statistik",
  "strafen",
  "termine",
  "verwaltung",
] as const;

/** Erste Pfadteile, die kein Club sind (Technik und künftige Bereiche). */
export const RESERVED_SEGMENTS = [
  "api",
  "_next",
  "icons",
  "sw.js",
  "manifest.webmanifest",
  "icon.svg",
  "apple-icon.png",
  "favicon.ico",
  "robots.txt",
  "gruenden",
  "betreiber",
  "impressum",
  "datenschutz",
] as const;

const BLOCKED = new Set<string>([...LEGACY_ROUTES, ...RESERVED_SEGMENTS]);

/** Kurzname im Link: 3–40 Zeichen, Kleinbuchstaben, Ziffern und Bindestriche, nicht reserviert. */
export function isValidClubSlug(slug: string) {
  return /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/.test(slug) && !slug.includes("--") && !BLOCKED.has(slug);
}

export const isReservedSegment = (segment: string) => BLOCKED.has(segment);

/** Hängt einen app-internen Pfad wie "/strafen?x=1" an den Club an: "/kc-kugelschaden/strafen?x=1". */
export function withClub(slug: string, path: string) {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  if (path === "/") return `/${slug}`;
  if (path.startsWith("/?") || path.startsWith("/#")) return `/${slug}${path.slice(1)}`;
  return `/${slug}${path}`;
}

/** Gegenstück zu withClub: "/kc-kugelschaden/strafen" → "/strafen". */
export function withoutClub(slug: string, pathname: string) {
  if (pathname === `/${slug}`) return "/";
  return pathname.startsWith(`/${slug}/`) ? pathname.slice(slug.length + 1) : pathname;
}
