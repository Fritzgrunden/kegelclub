import { and, eq, inArray, ne, not, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb } from "@/server/db/client";
import { clubs, profiles, roles as rolesTable, userRoles, users, type Role, type UserStatus } from "@/server/db/schema";
import { loadPermissions } from "@/server/services/roles";
import { createClub } from "@/server/services/clubs";
import { DEFAULT_CLUB_SLUG } from "@/lib/club-routes";
import type { Actor } from "@/server/auth/types";

const FAST_HASH = bcrypt.hashSync("Testpasswort123", 4);
export const TEST_PASSWORD = "Testpasswort123";

let counter = 0;

/** Club Nr. 1 aus der Migration – Standard für alle Tests. */
export async function defaultClubId() {
  const club = await getDb().query.clubs.findFirst({ where: eq(clubs.slug, DEFAULT_CLUB_SLUG) });
  if (!club) throw new Error("Standard-Club fehlt – Migration nicht gelaufen?");
  return club.id;
}

/** Aktueller Code des Einladungslinks eines Clubs. */
export async function inviteCodeOf(clubId: string) {
  const club = await getDb().query.clubs.findFirst({ where: eq(clubs.id, clubId) });
  return club!.inviteCode;
}

/** Weiterer Club mit Standardrollen, z. B. um die Trennung zwischen Clubs zu prüfen. */
export async function createTestClub(name = "Anderer Club") {
  counter++;
  const slug = `testclub-${counter}`;
  const id = await createClub({ slug, name });
  return { id, slug };
}

export async function createTestUser(
  opts: { roles?: Role[]; status?: UserStatus; firstName?: string; clubId?: string; email?: string } = {},
): Promise<Actor & { email: string }> {
  const db = getDb();
  counter++;
  const clubId = opts.clubId ?? (await defaultClubId());
  const email = opts.email ?? `test${counter}@demo.test`;
  const [user] = await db
    .insert(users)
    .values({ clubId, email, passwordHash: FAST_HASH, status: opts.status ?? "AKTIV" })
    .returning({ id: users.id });
  await db.insert(profiles).values({ userId: user.id, firstName: opts.firstName ?? `Test${counter}`, lastName: "Demo" });
  const roles: Role[] = Array.from(new Set<Role>(["MITGLIED", ...(opts.roles ?? [])]));
  await db.insert(userRoles).values(roles.map((role) => ({ userId: user.id, clubId, role })));
  return { id: user.id, clubId, permissions: await loadPermissions(user.id), email };
}

/** Rollen aus der Migration – nach jedem Test wiederhergestellt, weil Tests Rechte ändern. */
let seededRoles: (typeof rolesTable.$inferSelect)[] | null = null;

async function resetRoles(clubId: string) {
  const db = getDb();
  seededRoles ??= await db.select().from(rolesTable).where(eq(rolesTable.clubId, clubId));
  await db
    .delete(rolesTable)
    .where(and(eq(rolesTable.clubId, clubId), not(inArray(rolesTable.key, seededRoles.map((r) => r.key)))));
  for (const r of seededRoles) {
    await db.insert(rolesTable).values(r).onConflictDoUpdate({ target: [rolesTable.clubId, rolesTable.key], set: r });
  }
}

export async function truncateAll() {
  const db = getDb();
  const clubId = await defaultClubId();
  // Weitere Clubs samt Daten entfernen, Club Nr. 1 bleibt (mit seinen Rollen) bestehen.
  await db.delete(clubs).where(ne(clubs.id, clubId));
  await resetRoles(clubId);
  await db.update(clubs).set({ accentColor: "messing", logo: null, cashEnabled: true, statsEnabled: true, eventsEnabled: true }).where(eq(clubs.id, clubId));
  await db.execute(sql`
    truncate table cash_entries, push_subscriptions, penalties, penalty_types, event_participations, events, event_series, password_reset_tokens, sessions, rate_limits,
      user_roles, profiles, images, users, settings, founding_codes, operator_sessions, operators restart identity cascade
  `);
}
