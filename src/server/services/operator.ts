import "server-only";
import { and, desc, eq, gt, inArray, isNull, max, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  cashEntries,
  clubs,
  foundingCodes,
  operatorSessions,
  operators,
  penalties,
  profiles,
  sessions,
  userRoles,
  users,
  type ClubStatus,
} from "@/server/db/schema";
import { AppError, NotFoundError } from "@/lib/errors";
import { displayName } from "@/lib/format";
import { ADMIN_ROLE } from "@/lib/permissions";
import { emailSchema, passwordSchema } from "@/lib/validation";
import { generateToken, getDummyHash, hashPassword, hashToken, verifyPassword } from "@/server/auth/crypto";
import { consumeRateLimit, resetRateLimit } from "@/server/auth/rate-limit";
import { ADMIN_RESET_TOKEN_TTL_MS, createResetToken, resetUrl } from "./auth";
import { createFoundingCode } from "./clubs";

/**
 * Betreiber-Bereich: sieht alle Clubs, aber keine Strafen, Kasse oder Mitgliederdaten.
 * Jede Funktion verlangt eine angemeldete Betreiber-Person (`OperatorActor`).
 */
export interface OperatorActor {
  operatorId: string;
}

export const OPERATOR_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SETUP_TTL_MS = 48 * 60 * 60 * 1000;
const LOGIN_LIMIT = { attempts: 5, windowMs: 15 * 60 * 1000 };

/* ───────────── Zugang ───────────── */

/** Einrichtungslink für ein (neues) Betreiber-Konto; setzt auch ein vergessenes Passwort zurück. */
export async function createOperatorSetupToken(rawUsername: string) {
  const username = rawUsername.trim().toLowerCase();
  if (!emailSchema.safeParse(username).success) throw new AppError("Bitte eine gültige E-Mail-Adresse angeben.");
  const token = generateToken();
  const values = { setupTokenHash: hashToken(token), setupExpiresAt: new Date(Date.now() + SETUP_TTL_MS) };
  await db.insert(operators).values({ username, ...values }).onConflictDoUpdate({ target: operators.username, set: values });
  return token;
}

export async function getOperatorBySetupToken(token: string) {
  if (!token) return null;
  const op = await db.query.operators.findFirst({
    where: and(eq(operators.setupTokenHash, hashToken(token)), gt(operators.setupExpiresAt, new Date())),
    columns: { id: true, username: true },
  });
  return op ?? null;
}

export async function completeOperatorSetup(token: string, password: string) {
  const pw = passwordSchema.safeParse(password);
  if (!pw.success) throw new AppError(pw.error.issues[0].message, "VALIDATION", { password: pw.error.issues[0].message });
  const op = await getOperatorBySetupToken(token);
  if (!op) throw new AppError("Dieser Link ist ungültig oder abgelaufen.", "FORBIDDEN");
  await db
    .update(operators)
    .set({ passwordHash: await hashPassword(pw.data), setupTokenHash: null, setupExpiresAt: null })
    .where(eq(operators.id, op.id));
  // Alte Sitzungen beenden (z. B. nach vergessenem Passwort)
  await db.delete(operatorSessions).where(eq(operatorSessions.operatorId, op.id));
  return createOperatorSession(op.id);
}

export async function authenticateOperator(rawUsername: string, password: string, clientKey = "unknown") {
  const username = rawUsername.trim().toLowerCase();
  const key = `operator-login:${clientKey}`;
  if (!(await consumeRateLimit(key, LOGIN_LIMIT.attempts, LOGIN_LIMIT.windowMs))) {
    throw new AppError("Zu viele Anmeldeversuche. Bitte in 15 Minuten erneut versuchen.", "RATE_LIMIT");
  }
  const op = await db.query.operators.findFirst({ where: eq(operators.username, username) });
  const valid = await verifyPassword(password, op?.passwordHash ?? (await getDummyHash()));
  if (!op?.passwordHash || !valid) throw new AppError("E-Mail oder Passwort ist falsch.", "UNAUTHORIZED");
  await resetRateLimit(key);
  return createOperatorSession(op.id);
}

async function createOperatorSession(operatorId: string) {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + OPERATOR_SESSION_TTL_MS);
  await db.insert(operatorSessions).values({ id: hashToken(token), operatorId, expiresAt });
  return { token, expiresAt };
}

export async function getOperatorBySessionToken(token: string) {
  const [row] = await db
    .select({ id: operators.id, username: operators.username })
    .from(operatorSessions)
    .innerJoin(operators, eq(operators.id, operatorSessions.operatorId))
    .where(and(eq(operatorSessions.id, hashToken(token)), gt(operatorSessions.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

export async function deleteOperatorSession(token: string) {
  await db.delete(operatorSessions).where(eq(operatorSessions.id, hashToken(token)));
}

/* ───────────── Clubs ───────────── */

export interface ClubOverview {
  id: string;
  slug: string;
  name: string;
  status: ClubStatus;
  createdAt: Date;
  members: number;
  pending: number;
  lastActivity: Date | null;
}

/** Liste aller Clubs – nur Kennzahlen, keine Inhalte. */
export async function listClubsOverview(_op: OperatorActor): Promise<ClubOverview[]> {
  const [rows, memberRows, activityRows] = await Promise.all([
    db.select({ id: clubs.id, slug: clubs.slug, name: clubs.name, status: clubs.status, createdAt: clubs.createdAt }).from(clubs).orderBy(clubs.createdAt),
    db
      .select({
        clubId: users.clubId,
        members: sql<number>`count(*) filter (where ${users.status} in ('AKTIV', 'PASSIV'))`.mapWith(Number),
        pending: sql<number>`count(*) filter (where ${users.status} = 'AUSSTEHEND')`.mapWith(Number),
      })
      .from(users)
      .groupBy(users.clubId),
    db.select({ clubId: users.clubId, last: max(sessions.createdAt) }).from(sessions).innerJoin(users, eq(users.id, sessions.userId)).groupBy(users.clubId),
  ]);
  const membersBy = new Map(memberRows.map((r) => [r.clubId, r]));
  const activityBy = new Map(activityRows.map((r) => [r.clubId, r.last]));
  return rows.map((c) => ({
    ...c,
    members: membersBy.get(c.id)?.members ?? 0,
    pending: membersBy.get(c.id)?.pending ?? 0,
    lastActivity: activityBy.get(c.id) ?? null,
  }));
}

async function requireClubRow(clubId: string) {
  const club = await db.query.clubs.findFirst({ where: eq(clubs.id, clubId) });
  if (!club) throw new NotFoundError("Club nicht gefunden.");
  return club;
}

/** Gesperrt: niemand kann sich mehr anmelden, bestehende Sitzungen gelten nicht mehr. */
export async function setClubStatus(_op: OperatorActor, clubId: string, status: ClubStatus) {
  await requireClubRow(clubId);
  await db.update(clubs).set({ status }).where(eq(clubs.id, clubId));
}

/** Löscht einen Club mit allen Daten. Zur Sicherheit muss der Link-Name des Clubs eingegeben werden. */
export async function deleteClub(_op: OperatorActor, clubId: string, confirmSlug: string) {
  const club = await requireClubRow(clubId);
  if (confirmSlug.trim().toLowerCase() !== club.slug) {
    throw new AppError("Zur Bestätigung bitte genau den Link-Namen des Clubs eingeben.", "VALIDATION", { confirm: `Bitte „${club.slug}“ eingeben.` });
  }
  await db.transaction(async (tx) => {
    // Strafen und Kassenbuch zuerst: sie verweisen geschützt auf Strafarten und Mitglieder.
    await tx.delete(penalties).where(eq(penalties.clubId, clubId));
    await tx.delete(cashEntries).where(eq(cashEntries.clubId, clubId));
    await tx.delete(clubs).where(eq(clubs.id, clubId));
  });
}

/* ───────────── Gründungslinks ───────────── */

export async function listFoundingCodes(_op: OperatorActor) {
  return db
    .select({
      code: foundingCodes.code,
      note: foundingCodes.note,
      createdAt: foundingCodes.createdAt,
      usedAt: foundingCodes.usedAt,
      revokedAt: foundingCodes.revokedAt,
      clubName: clubs.name,
      clubSlug: clubs.slug,
    })
    .from(foundingCodes)
    .leftJoin(clubs, eq(clubs.id, foundingCodes.clubId))
    .orderBy(desc(foundingCodes.createdAt));
}

export async function createFoundingLink(_op: OperatorActor, note?: string) {
  return createFoundingCode(note);
}

export async function revokeFoundingCode(_op: OperatorActor, code: string) {
  await db
    .update(foundingCodes)
    .set({ revokedAt: new Date() })
    .where(and(eq(foundingCodes.code, code), isNull(foundingCodes.usedAt), isNull(foundingCodes.revokedAt)));
}

/* ───────────── Notfall: Admin-Passwort ───────────── */

/** Nur Namen der Admin-Personen eines Clubs – mehr braucht der Notfall nicht. */
export async function listClubAdmins(_op: OperatorActor, clubId: string) {
  const rows = await db
    .select({ id: users.id, firstName: profiles.firstName, lastName: profiles.lastName, nickname: profiles.nickname })
    .from(userRoles)
    .innerJoin(users, eq(users.id, userRoles.userId))
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(and(eq(userRoles.clubId, clubId), eq(userRoles.role, ADMIN_ROLE), inArray(users.status, ["AKTIV", "PASSIV"])));
  return rows.map((r) => ({ id: r.id, name: displayName(r) }));
}

export async function createAdminEmergencyLink(op: OperatorActor, clubId: string, userId: string, origin?: string) {
  const club = await requireClubRow(clubId);
  const admins = await listClubAdmins(op, clubId);
  if (!admins.some((a) => a.id === userId)) throw new NotFoundError("Admin nicht gefunden.");
  return resetUrl(club.slug, await createResetToken(userId, ADMIN_RESET_TOKEN_TTL_MS), origin);
}
