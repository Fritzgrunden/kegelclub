import "server-only";
import { and, asc, desc, eq, gte, inArray, lt, lte, max, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { db } from "@/server/db";
import {
  eventParticipations,
  eventSeries,
  events,
  profiles,
  users,
  type EventKind,
  type EventStatus,
  type RsvpStatus,
} from "@/server/db/schema";
import { AppError, NotFoundError } from "@/lib/errors";
import { addDaysYmd, toYmd, zonedToUtc } from "@/lib/dates";
import { displayName } from "@/lib/format";
import { generateOccurrenceDates } from "@/lib/recurrence";
import { hasPermission } from "@/lib/permissions";
import { isRsvpClosed } from "@/lib/rsvp";
import { eventInputSchema, zodFieldErrors, type EventInput } from "@/lib/validation";
import { assertCan } from "@/server/auth/guard";
import type { Actor } from "@/server/auth/types";

export type EventRow = typeof events.$inferSelect;
export type EditScope = "EINZELN" | "SERIE";
export type DeleteScope = "EINZELN" | "FOLGENDE";

function parseInput(raw: unknown): EventInput {
  const parsed = eventInputSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("Bitte die markierten Felder prüfen.", "VALIDATION", zodFieldErrors(parsed.error));
  const input = parsed.data;
  if (input.kind === "KEGELABEND") input.eventType = null;
  else input.eventType ??= "SONSTIGES";
  return input;
}

function computeEnd(input: EventInput, startsAt: Date): Date | null {
  if (!input.endDate && !input.endTime) return null;
  const endsAt = zonedToUtc(input.endDate ?? input.date, input.endTime ?? "23:59");
  if (endsAt <= startsAt) {
    throw new AppError("Das Ende muss nach dem Beginn liegen.", "VALIDATION", { endTime: "Das Ende muss nach dem Beginn liegen." });
  }
  return endsAt;
}

/** Termin muss zum Club gehören – sonst „nicht gefunden“. */
async function findEventInClub(clubId: string, eventId: string) {
  const event = await db.query.events.findFirst({ where: and(eq(events.id, eventId), eq(events.clubId, clubId)) });
  if (!event) throw new NotFoundError("Termin nicht gefunden.");
  return event;
}

/* ───────────── Anlegen ───────────── */

export async function createEvent(actor: Actor, raw: unknown, imageId: string | null = null) {
  assertCan(actor, "events:manage");
  const input = parseInput(raw);

  const common = {
    clubId: actor.clubId,
    kind: input.kind,
    eventType: input.eventType ?? null,
    title: input.title,
    description: input.description,
    location: input.location,
    rsvpDeadlineHours: input.rsvpDeadlineHours,
    imageId,
    createdById: actor.id,
  };

  if (input.recurrence === "KEINE") {
    const startsAt = zonedToUtc(input.date, input.time);
    const [row] = await db
      .insert(events)
      .values({ ...common, startsAt, endsAt: computeEnd(input, startsAt) })
      .returning({ id: events.id });
    return { eventId: row.id, seriesId: null, count: 1 };
  }

  const monthly = input.recurrence === "MONATLICH_WOCHENTAG";
  const rule = {
    startDate: input.date,
    recurrence: input.recurrence,
    intervalDays: input.recurrence === "INDIVIDUELL" ? input.intervalDays : null,
    monthWeek: monthly ? input.monthWeek : null,
    weekday: monthly ? input.weekday : null,
  };
  let dates: string[];
  try {
    dates = generateOccurrenceDates({ ...rule, endDate: input.seriesEndDate });
  } catch (e) {
    throw new AppError(e instanceof Error ? e.message : "Ungültige Wiederholung.");
  }
  if (dates.length === 0) throw new AppError("Mit diesen Angaben entsteht kein einziger Termin.");

  return db.transaction(async (tx) => {
    const [series] = await tx
      .insert(eventSeries)
      .values({ ...common, ...rule, startTime: input.time, endDate: input.seriesEndDate })
      .returning({ id: eventSeries.id });

    const inserted = await tx
      .insert(events)
      .values(dates.map((d) => ({ ...common, seriesId: series.id, seriesDate: d, startsAt: zonedToUtc(d, input.time) })))
      .returning({ id: events.id, startsAt: events.startsAt });
    inserted.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    return { eventId: inserted[0].id, seriesId: series.id, count: inserted.length };
  });
}

/* ───────────── Bearbeiten ───────────── */

/**
 * scope = EINZELN: nur dieser Termin; ein Serientermin wird dabei „abgekoppelt“ (isDetached),
 *                  damit spätere Serienänderungen ihn nicht überschreiben.
 * scope = SERIE:   Serienregel + alle zukünftigen, nicht abgekoppelten Termine.
 *                  Ein späteres Serienende verlängert die Serie, ein früheres entfernt überzählige Termine.
 *                  Der Wiederholungsrhythmus selbst bleibt unverändert (dafür neue Serie anlegen).
 */
export async function updateEvent(actor: Actor, eventId: string, raw: unknown, scope: EditScope = "EINZELN") {
  assertCan(actor, "events:manage");
  const existing = await findEventInClub(actor.clubId, eventId);
  const input = parseInput({ ...(raw as object), kind: existing.kind });

  if (scope === "EINZELN" || !existing.seriesId) {
    const startsAt = zonedToUtc(input.date, input.time);
    await db
      .update(events)
      .set({
        eventType: input.eventType ?? null,
        title: input.title,
        description: input.description,
        location: input.location,
        rsvpDeadlineHours: input.rsvpDeadlineHours,
        startsAt,
        endsAt: computeEnd(input, startsAt),
        isDetached: existing.seriesId !== null,
        updatedAt: new Date(),
      })
      .where(eq(events.id, eventId));
    return { updated: 1 };
  }

  const seriesId = existing.seriesId;
  const series = await db.query.eventSeries.findFirst({ where: eq(eventSeries.id, seriesId) });
  if (!series) throw new NotFoundError("Serie nicht gefunden.");
  const now = new Date();

  return db.transaction(async (tx) => {
    await tx
      .update(eventSeries)
      .set({
        eventType: input.eventType ?? null,
        title: input.title,
        description: input.description,
        location: input.location,
        startTime: input.time,
        endDate: input.seriesEndDate,
        rsvpDeadlineHours: input.rsvpDeadlineHours,
        updatedAt: now,
      })
      .where(eq(eventSeries.id, seriesId));

    const future = await tx
      .select({ id: events.id, seriesDate: events.seriesDate })
      .from(events)
      .where(and(eq(events.seriesId, seriesId), eq(events.isDetached, false), gte(events.startsAt, now)));

    for (const ev of future) {
      if (!ev.seriesDate) continue;
      await tx
        .update(events)
        .set({
          eventType: input.eventType ?? null,
          title: input.title,
          description: input.description,
          location: input.location,
          rsvpDeadlineHours: input.rsvpDeadlineHours,
          startsAt: zonedToUtc(ev.seriesDate, input.time),
          updatedAt: now,
        })
        .where(eq(events.id, ev.id));
    }

    // Serienende verkürzt → zukünftige Termine nach dem Ende entfernen.
    if (input.seriesEndDate) {
      await tx
        .delete(events)
        .where(and(eq(events.seriesId, seriesId), gte(events.startsAt, now), sql`${events.seriesDate} > ${input.seriesEndDate}`));
    }

    // Serienende verlängert → fehlende Termine nach dem letzten vorhandenen ergänzen.
    const [{ last }] = await tx.select({ last: max(events.seriesDate) }).from(events).where(eq(events.seriesId, seriesId));
    const all = generateOccurrenceDates({ ...series, endDate: input.seriesEndDate });
    const today = toYmd(now);
    const missing = all.filter((d) => (!last || d > last) && d >= today);
    if (missing.length > 0) {
      await tx.insert(events).values(
        missing.map((d) => ({
          clubId: series.clubId,
          seriesId,
          seriesDate: d,
          kind: series.kind,
          eventType: input.eventType ?? null,
          title: input.title,
          description: input.description,
          location: input.location,
          imageId: series.imageId,
          rsvpDeadlineHours: input.rsvpDeadlineHours,
          startsAt: zonedToUtc(d, input.time),
          createdById: actor.id,
        })),
      );
    }
    return { updated: future.length, added: missing.length };
  });
}

export async function setEventImage(actor: Actor, eventId: string, imageId: string | null) {
  assertCan(actor, "events:manage");
  await db
    .update(events)
    .set({ imageId, updatedAt: new Date() })
    .where(and(eq(events.id, eventId), eq(events.clubId, actor.clubId)));
}

export async function setEventStatus(actor: Actor, eventId: string, status: EventStatus) {
  assertCan(actor, "events:manage");
  const res = await db
    .update(events)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(events.id, eventId), eq(events.clubId, actor.clubId)))
    .returning({ id: events.id });
  if (res.length === 0) throw new NotFoundError("Termin nicht gefunden.");
}

export async function deleteEvent(actor: Actor, eventId: string, scope: DeleteScope = "EINZELN") {
  assertCan(actor, "events:manage");
  const existing = await findEventInClub(actor.clubId, eventId);

  if (scope === "FOLGENDE" && existing.seriesId && existing.seriesDate) {
    const seriesId = existing.seriesId;
    const fromDate = existing.seriesDate;
    await db.transaction(async (tx) => {
      await tx.delete(events).where(and(eq(events.seriesId, seriesId), sql`${events.seriesDate} >= ${fromDate}`));
      await tx.update(eventSeries).set({ endDate: addDaysYmd(fromDate, -1), updatedAt: new Date() }).where(eq(eventSeries.id, seriesId));
    });
    return;
  }
  await db.delete(events).where(eq(events.id, eventId));
}

/* ───────────── Lesen ───────────── */

export async function getEvent(clubId: string, eventId: string) {
  const event = await db.query.events.findFirst({ where: and(eq(events.id, eventId), eq(events.clubId, clubId)) });
  if (!event) return null;
  const series = event.seriesId ? await db.query.eventSeries.findFirst({ where: eq(eventSeries.id, event.seriesId) }) : null;
  return { ...event, series: series ?? null };
}

export interface ListOptions {
  kind?: EventKind;
  from?: Date;
  to?: Date;
  order?: "asc" | "desc";
  limit?: number;
  includeCancelled?: boolean;
}

export async function listEvents(clubId: string, opts: ListOptions = {}) {
  const conditions = [eq(events.clubId, clubId)];
  if (opts.kind) conditions.push(eq(events.kind, opts.kind));
  if (opts.from) conditions.push(gte(events.startsAt, opts.from));
  if (opts.to) conditions.push(lt(events.startsAt, opts.to));
  if (opts.includeCancelled === false) conditions.push(sql`${events.status} <> 'ABGESAGT'`);
  const rows = await db
    .select()
    .from(events)
    .where(and(...conditions))
    .orderBy(opts.order === "desc" ? desc(events.startsAt) : asc(events.startsAt))
    .limit(opts.limit ?? 500);
  return rows;
}

/** Termine, die noch laufen oder kommen (Beginn ab heute 00:00 bzw. vor max. 6 Std.). */
export function upcomingThreshold() {
  return new Date(Date.now() - 6 * 60 * 60 * 1000);
}

export async function getNextEvent(clubId: string, kind?: EventKind) {
  const [next] = await listEvents(clubId, { kind, from: upcomingThreshold(), limit: 1, includeCancelled: false });
  return next ?? null;
}

/* ───────────── Teilnahme ───────────── */

/** Nach Ablauf der Frist dürfen nur noch Termin-Verwalter (Admins) Rückmeldungen ändern. */
async function assertRsvpOpen(actor: Actor, eventId: string) {
  const event = await db.query.events.findFirst({
    where: and(eq(events.id, eventId), eq(events.clubId, actor.clubId)),
    columns: { id: true, status: true, startsAt: true, rsvpDeadlineHours: true },
  });
  if (!event) throw new NotFoundError("Termin nicht gefunden.");
  if (event.status === "ABGESAGT") throw new AppError("Dieser Termin wurde abgesagt.");
  if (isRsvpClosed(event) && !hasPermission(actor, "events:manage")) {
    throw new AppError("Die Frist für Zu- und Absagen ist abgelaufen. Bitte melde dich beim Vorstand.");
  }
}

export const MAX_RSVP_NOTE_LENGTH = 200;

function cleanNote(note: string | null | undefined): string | null {
  const v = (note ?? "").trim();
  if (v.length > MAX_RSVP_NOTE_LENGTH) throw new AppError(`Der Hinweis darf höchstens ${MAX_RSVP_NOTE_LENGTH} Zeichen lang sein.`);
  return v === "" ? null : v;
}

export async function setParticipation(actor: Actor, eventId: string, status: RsvpStatus, note?: string | null) {
  assertCan(actor, "events:rsvp");
  await assertRsvpOpen(actor, eventId);
  const cleaned = cleanNote(note);
  await db
    .insert(eventParticipations)
    .values({ eventId, userId: actor.id, status, note: cleaned })
    .onConflictDoUpdate({
      target: [eventParticipations.eventId, eventParticipations.userId],
      set: { status, note: cleaned, updatedAt: new Date() },
    });
}

/** Admin trägt die Rückmeldung eines anderen Mitglieds ein – z. B. nach Fristende auf Zuruf. Ein Hinweis bleibt erhalten. */
export async function setParticipationFor(actor: Actor, eventId: string, userId: string, status: RsvpStatus) {
  assertCan(actor, "events:manage");
  const event = await db.query.events.findFirst({
    where: and(eq(events.id, eventId), eq(events.clubId, actor.clubId)),
    columns: { id: true, status: true },
  });
  if (!event) throw new NotFoundError("Termin nicht gefunden.");
  if (event.status === "ABGESAGT") throw new AppError("Dieser Termin wurde abgesagt.");
  const member = await db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.clubId, actor.clubId)),
    columns: { id: true, status: true },
  });
  if (!member || (member.status !== "AKTIV" && member.status !== "PASSIV")) throw new NotFoundError("Mitglied nicht gefunden.");

  await db
    .insert(eventParticipations)
    .values({ eventId, userId, status })
    .onConflictDoUpdate({
      target: [eventParticipations.eventId, eventParticipations.userId],
      set: { status, updatedAt: new Date() },
    });
}

export interface ParticipantInfo {
  userId: string;
  displayName: string;
  firstName: string;
  lastName: string;
  avatarImageId: string | null;
  note: string | null;
}

export interface ParticipationOverview {
  zugesagt: ParticipantInfo[];
  abgesagt: ParticipantInfo[];
}

/** Zusagen/Absagen. Aktive Mitglieder ohne Rückmeldung gelten als zugesagt. */
export async function getParticipationOverview(clubId: string, eventId: string): Promise<ParticipationOverview> {
  const members = await db
    .select({
      userId: users.id,
      status: users.status,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
      nickname: profiles.nickname,
      avatarImageId: profiles.avatarImageId,
    })
    .from(users)
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(and(eq(users.clubId, clubId), inArray(users.status, ["AKTIV", "PASSIV"])))
    .orderBy(asc(profiles.firstName));
  const responses = await db.select().from(eventParticipations).where(eq(eventParticipations.eventId, eventId));
  const byUser = new Map(responses.map((r) => [r.userId, r]));

  const result: ParticipationOverview = { zugesagt: [], abgesagt: [] };
  for (const m of members) {
    const response = byUser.get(m.userId);
    const info: ParticipantInfo = {
      userId: m.userId,
      displayName: displayName(m),
      firstName: m.firstName,
      lastName: m.lastName,
      avatarImageId: m.avatarImageId,
      note: response?.note ?? null,
    };
    const status = response?.status ?? (m.status === "AKTIV" ? "ZUGESAGT" : null);
    if (status === "ZUGESAGT") result.zugesagt.push(info);
    else if (status === "ABGESAGT") result.abgesagt.push(info);
  }
  return result;
}

export interface ParticipationCounts {
  zugesagt: number;
  abgesagt: number;
}

export async function getParticipationCounts(clubId: string, eventIds: string[]): Promise<Map<string, ParticipationCounts>> {
  const result = new Map<string, ParticipationCounts>();
  if (eventIds.length === 0) return result;
  const [{ active }] = await db
    .select({ active: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.clubId, clubId), eq(users.status, "AKTIV")));
  const rows = await db
    .select({
      eventId: eventParticipations.eventId,
      status: eventParticipations.status,
      userStatus: users.status,
      n: sql<number>`count(*)::int`,
    })
    .from(eventParticipations)
    .innerJoin(users, eq(users.id, eventParticipations.userId))
    .where(and(eq(users.clubId, clubId), inArray(eventParticipations.eventId, eventIds), inArray(users.status, ["AKTIV", "PASSIV"])))
    .groupBy(eventParticipations.eventId, eventParticipations.status, users.status);

  for (const id of eventIds) {
    const own = rows.filter((r) => r.eventId === id);
    const zugesagt = own.filter((r) => r.status === "ZUGESAGT").reduce((s, r) => s + Number(r.n), 0);
    const abgesagt = own.filter((r) => r.status === "ABGESAGT").reduce((s, r) => s + Number(r.n), 0);
    const answeredActive = own.filter((r) => r.userStatus === "AKTIV").reduce((s, r) => s + Number(r.n), 0);
    // Aktive ohne Rückmeldung zählen als Zusage
    result.set(id, { zugesagt: zugesagt + Math.max(Number(active) - answeredActive, 0), abgesagt });
  }
  return result;
}

export interface MyParticipation {
  /** null = passives Mitglied ohne Rückmeldung */
  status: RsvpStatus | null;
  note: string | null;
}

/** Eigene Rückmeldungen; ohne Datensatz gilt ein aktives Mitglied als zugesagt. */
export async function getMyParticipation(userId: string, eventIds: string[]): Promise<Map<string, MyParticipation>> {
  const result = new Map<string, MyParticipation>();
  if (eventIds.length === 0) return result;
  const [me, rows] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, userId), columns: { status: true } }),
    db
      .select()
      .from(eventParticipations)
      .where(and(eq(eventParticipations.userId, userId), inArray(eventParticipations.eventId, eventIds))),
  ]);
  const byEvent = new Map(rows.map((r) => [r.eventId, r]));
  const fallback: RsvpStatus | null = me?.status === "AKTIV" ? "ZUGESAGT" : null;
  for (const id of eventIds) {
    const row = byEvent.get(id);
    result.set(id, { status: row?.status ?? fallback, note: row?.note ?? null });
  }
  return result;
}

/**
 * SQL-Bedingung „Mitglied nimmt an diesem Termin teil“: ausdrücklich zugesagt – oder ohne Rückmeldung,
 * aktiv und bei Terminbeginn schon registriert (Standard ist Zusage). Nur Termine des eigenen Clubs zählen.
 */
export function participatesSql(userId: SQLWrapper | string, eventId: SQLWrapper, eventStartsAt: SQLWrapper, eventClubId: SQLWrapper): SQL {
  const uid = typeof userId === "string" ? sql`${userId}::uuid` : userId;
  return sql`(
    exists (select 1 from ${eventParticipations} ep where ep.event_id = ${eventId} and ep.user_id = ${uid} and ep.status = 'ZUGESAGT')
    or (
      not exists (select 1 from ${eventParticipations} ep where ep.event_id = ${eventId} and ep.user_id = ${uid})
      and exists (select 1 from ${users} u where u.id = ${uid} and u.club_id = ${eventClubId} and u.status = 'AKTIV' and u.created_at <= ${eventStartsAt})
    )
  )`;
}

/** Teilnahmen eines Mitglieds (für Profil/Statistik). */
export async function listParticipationsOfUser(userId: string, opts: { past: boolean; limit?: number }) {
  const now = new Date();
  return db
    .select({ id: events.id, title: events.title, kind: events.kind, startsAt: events.startsAt })
    .from(events)
    .where(
      and(
        participatesSql(userId, events.id, events.startsAt, events.clubId),
        opts.past ? lt(events.startsAt, now) : gte(events.startsAt, now),
        sql`${events.status} <> 'ABGESAGT'`,
      ),
    )
    .orderBy(opts.past ? desc(events.startsAt) : asc(events.startsAt))
    .limit(opts.limit ?? 10);
}

/** Termine im Zeitraum (für Kalender). */
export async function listEventsBetween(clubId: string, from: Date, to: Date) {
  return db
    .select()
    .from(events)
    .where(and(eq(events.clubId, clubId), gte(events.startsAt, from), lte(events.startsAt, to)))
    .orderBy(asc(events.startsAt));
}
