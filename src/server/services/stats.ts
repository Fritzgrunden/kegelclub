import "server-only";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { events, profiles, users } from "@/server/db/schema";
import { participatesSql } from "./events";
import { displayName } from "@/lib/format";
import { zonedToUtc } from "@/lib/dates";

/** Vergangene, nicht abgesagte Kegelabende – optional für ein Jahr. */
function pastEvenings(clubId: string, year?: number) {
  return [
    eq(events.clubId, clubId),
    eq(events.kind, "KEGELABEND"),
    lt(events.startsAt, new Date()),
    sql`${events.status} <> 'ABGESAGT'`,
    ...(year ? [gte(events.startsAt, zonedToUtc(`${year}-01-01`, "00:00")), lt(events.startsAt, zonedToUtc(`${year + 1}-01-01`, "00:00"))] : []),
  ];
}

export interface AttendanceRow {
  userId: string;
  displayName: string;
  firstName: string;
  lastName: string;
  avatarImageId: string | null;
  attended: number;
  /** Anteil an allen Kegelabenden im Zeitraum, 0–100 */
  percent: number;
}

/** Anwesenheit: Wer war bei wie vielen Kegelabenden dabei (Zusage zählt – ohne Absage gilt man als zugesagt)? */
export async function getAttendance(clubId: string, year?: number): Promise<{ evenings: number; members: AttendanceRow[] }> {
  const attended = sql<number>`count(${events.id})::int`;
  const [[{ evenings }], rows] = await Promise.all([
    db.select({ evenings: sql<number>`count(*)::int` }).from(events).where(and(...pastEvenings(clubId, year))),
    db
      .select({
        userId: users.id,
        firstName: profiles.firstName,
        lastName: profiles.lastName,
        nickname: profiles.nickname,
        avatarImageId: profiles.avatarImageId,
        attended,
      })
      .from(users)
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(events, and(...pastEvenings(clubId, year), participatesSql(users.id, events.id, events.startsAt, events.clubId)))
      .where(and(eq(users.clubId, clubId), inArray(users.status, ["AKTIV", "PASSIV"])))
      .groupBy(users.id, profiles.firstName, profiles.lastName, profiles.nickname, profiles.avatarImageId)
      .orderBy(desc(attended), profiles.firstName),
  ]);
  const total = Number(evenings);
  return {
    evenings: total,
    members: rows.map((r) => ({
      userId: r.userId,
      displayName: displayName(r),
      firstName: r.firstName,
      lastName: r.lastName,
      avatarImageId: r.avatarImageId,
      attended: Number(r.attended),
      percent: total ? Math.round((Number(r.attended) / total) * 100) : 0,
    })),
  };
}

/** Anzahl besuchter Kegelabende eines Mitglieds. */
export async function getEveningsAttended(clubId: string, userId: string, year?: number) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(events)
    .where(and(participatesSql(userId, events.id, events.startsAt, events.clubId), ...pastEvenings(clubId, year)));
  return Number(row?.n ?? 0);
}
