import "server-only";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { db } from "@/server/db";
import { profiles, roles as rolesTable, userRoles, users, type Role, type UserStatus } from "@/server/db/schema";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { ADMIN_ROLE, hasPermission, MEMBER_ROLE } from "@/lib/permissions";
import { displayName } from "@/lib/format";
import { emailSchema, profileSchema, zodFieldErrors } from "@/lib/validation";
import { assertCan } from "@/server/auth/guard";
import type { Actor } from "@/server/auth/types";
import { deleteImage, storeImage } from "./images";
import { requireUserInClub } from "./scope";

export interface MemberRole {
  key: Role;
  name: string;
}

export interface Member {
  id: string;
  email: string;
  status: UserStatus;
  /** Sortiert wie in der Rollenverwaltung; MITGLIED steht vorn. */
  roles: MemberRole[];
  firstName: string;
  lastName: string;
  nickname: string | null;
  displayName: string;
  birthday: string | null;
  phone: string | null;
  avatarImageId: string | null;
  createdAt: Date;
}

const memberColumns = {
  id: users.id,
  email: users.email,
  status: users.status,
  createdAt: users.createdAt,
  firstName: profiles.firstName,
  lastName: profiles.lastName,
  nickname: profiles.nickname,
  birthday: profiles.birthday,
  phone: profiles.phone,
  avatarImageId: profiles.avatarImageId,
};

async function attachRoles<T extends { id: string; firstName: string; lastName: string; nickname: string | null }>(
  rows: T[],
): Promise<(T & { roles: MemberRole[]; displayName: string })[]> {
  if (rows.length === 0) return [];
  const roleRows = await db
    .select({ userId: userRoles.userId, key: rolesTable.key, name: rolesTable.name })
    .from(userRoles)
    .innerJoin(rolesTable, and(eq(rolesTable.key, userRoles.role), eq(rolesTable.clubId, userRoles.clubId)))
    .where(inArray(userRoles.userId, rows.map((r) => r.id)))
    .orderBy(asc(rolesTable.sortOrder), asc(rolesTable.name));
  return rows.map((r) => ({
    ...r,
    roles: roleRows.filter((x) => x.userId === r.id).map(({ key, name }) => ({ key, name })),
    displayName: displayName(r),
  }));
}

/** Mitglieder mit Status AKTIV/PASSIV; optional alle (Admin-Ansicht). */
export async function listMembers(clubId: string, opts: { includeAll?: boolean } = {}): Promise<Member[]> {
  const statuses: UserStatus[] = opts.includeAll ? ["AUSSTEHEND", "AKTIV", "PASSIV", "INAKTIV"] : ["AKTIV", "PASSIV"];
  const rows = await db
    .select(memberColumns)
    .from(users)
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(and(eq(users.clubId, clubId), inArray(users.status, statuses)))
    .orderBy(asc(profiles.firstName), asc(profiles.lastName));
  return attachRoles(rows);
}

/** Mitglieder, die bei Terminen erwartet werden (nur aktive). */
export async function listActiveMemberIds(clubId: string) {
  const rows = await db.select({ id: users.id }).from(users).where(and(eq(users.clubId, clubId), eq(users.status, "AKTIV")));
  return rows.map((r) => r.id);
}

export async function getMember(clubId: string, id: string): Promise<Member | null> {
  const rows = await db
    .select(memberColumns)
    .from(users)
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(and(eq(users.id, id), eq(users.clubId, clubId)));
  const [m] = await attachRoles(rows);
  return m ?? null;
}

/** Datenschutz: Nur man selbst und Verwalter sehen Kontaktdaten. */
export function canSeePrivateData(viewer: Actor, memberId: string) {
  return viewer.id === memberId || hasPermission(viewer, "members:manage");
}

export async function updateProfile(actor: Actor, userId: string, raw: unknown) {
  if (actor.id === userId) assertCan(actor, "profile:edit-own");
  else assertCan(actor, "members:manage");
  await requireUserInClub(actor.clubId, userId);

  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("Bitte die markierten Felder prüfen.", "VALIDATION", zodFieldErrors(parsed.error));
  const result = await db.update(profiles).set({ ...parsed.data, updatedAt: new Date() }).where(eq(profiles.userId, userId)).returning();
  if (result.length === 0) throw new NotFoundError("Mitglied nicht gefunden.");
}

export async function updateEmail(actor: Actor, userId: string, rawEmail: string) {
  assertCan(actor, "members:manage");
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) throw new AppError("Bitte eine gültige E-Mail-Adresse angeben.", "VALIDATION", { email: parsed.error.issues[0].message });
  await requireUserInClub(actor.clubId, userId);
  const existing = await db.query.users.findFirst({ where: and(eq(users.clubId, actor.clubId), eq(users.email, parsed.data)) });
  if (existing && existing.id !== userId) throw new AppError("Diese E-Mail-Adresse wird bereits verwendet.", "CONFLICT", { email: "Bereits vergeben." });
  await db.update(users).set({ email: parsed.data, updatedAt: new Date() }).where(eq(users.id, userId));
}

export const hasRole = (m: Pick<Member, "roles">, key: Role) => m.roles.some((r) => r.key === key);

async function countActiveAdmins(clubId: string, excludeUserId?: string) {
  const rows = await db
    .select({ userId: userRoles.userId })
    .from(userRoles)
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(and(eq(users.clubId, clubId), eq(userRoles.role, ADMIN_ROLE), inArray(users.status, ["AKTIV", "PASSIV"])));
  return rows.filter((r) => r.userId !== excludeUserId).length;
}

export async function setUserStatus(actor: Actor, userId: string, status: UserStatus) {
  assertCan(actor, "members:manage");
  if (actor.id === userId && status !== "AKTIV" && status !== "PASSIV") {
    throw new AppError("Du kannst dein eigenes Konto nicht sperren.");
  }
  const target = await getMember(actor.clubId, userId);
  if (!target) throw new NotFoundError("Mitglied nicht gefunden.");
  if (hasRole(target, ADMIN_ROLE) && (status === "INAKTIV" || status === "AUSSTEHEND") && (await countActiveAdmins(actor.clubId, userId)) === 0) {
    throw new AppError("Der letzte Admin kann nicht gesperrt werden.");
  }
  await db.update(users).set({ status, updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function setUserRoles(actor: Actor, userId: string, roles: Role[]) {
  assertCan(actor, "roles:assign");
  const known = new Set((await db.select({ key: rolesTable.key }).from(rolesTable).where(eq(rolesTable.clubId, actor.clubId))).map((r) => r.key));
  const next = Array.from(new Set<Role>([MEMBER_ROLE, ...roles])).filter((r) => known.has(r));
  const target = await getMember(actor.clubId, userId);
  if (!target) throw new NotFoundError("Mitglied nicht gefunden.");
  if (hasRole(target, ADMIN_ROLE) && !next.includes(ADMIN_ROLE) && (await countActiveAdmins(actor.clubId, userId)) === 0) {
    throw new AppError("Es muss mindestens ein Admin übrig bleiben.");
  }
  await db.transaction(async (tx) => {
    await tx.delete(userRoles).where(eq(userRoles.userId, userId));
    await tx.insert(userRoles).values(next.map((role) => ({ userId, clubId: actor.clubId, role })));
  });
}

/** Nur nicht freigeschaltete Registrierungen dürfen gelöscht werden – sonst Status „INAKTIV“ (Historie bleibt). */
export async function rejectRegistration(actor: Actor, userId: string) {
  assertCan(actor, "members:manage");
  const target = await requireUserInClub(actor.clubId, userId);
  if (target.status !== "AUSSTEHEND") throw new AppError("Nur offene Registrierungen können gelöscht werden.");
  await db.delete(users).where(eq(users.id, userId));
}

export async function setAvatar(actor: Actor, userId: string, file: File) {
  if (actor.id !== userId && !hasPermission(actor, "members:manage")) throw new ForbiddenError();
  await requireUserInClub(actor.clubId, userId);
  const profile = await db.query.profiles.findFirst({ where: eq(profiles.userId, userId) });
  if (!profile) throw new NotFoundError("Mitglied nicht gefunden.");
  const imageId = await storeImage(file, actor);
  await db.update(profiles).set({ avatarImageId: imageId, updatedAt: new Date() }).where(eq(profiles.userId, userId));
  if (profile.avatarImageId) await deleteImage(profile.avatarImageId);
  return imageId;
}

export async function removeAvatar(actor: Actor, userId: string) {
  if (actor.id !== userId && !hasPermission(actor, "members:manage")) throw new ForbiddenError();
  await requireUserInClub(actor.clubId, userId);
  const profile = await db.query.profiles.findFirst({ where: eq(profiles.userId, userId) });
  if (!profile?.avatarImageId) return;
  await db.update(profiles).set({ avatarImageId: null }).where(eq(profiles.userId, userId));
  await deleteImage(profile.avatarImageId);
}

export async function countPendingRegistrations(clubId: string) {
  const [row] = await db.select({ n: count() }).from(users).where(and(eq(users.clubId, clubId), eq(users.status, "AUSSTEHEND")));
  return row.n;
}
