import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { eventParticipations, events, users } from "@/server/db/schema";
import { getAttendance, getEveningsAttended } from "@/server/services/stats";
import { toHm, toYmd } from "@/lib/dates";
import {
  createEvent,
  deleteEvent,
  getMyParticipation,
  getParticipationCounts,
  listParticipationsOfUser,
  getParticipationOverview,
  setEventStatus,
  setParticipation,
  setParticipationFor,
  updateEvent,
} from "@/server/services/events";
import { createTestUser, truncateAll, defaultClubId } from "./helpers";

let CLUB = "";

beforeEach(async () => {
  await truncateAll();
  CLUB = await defaultClubId();
});

function future(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

describe("Wiederkehrende Kegelabende", () => {
  it("legt eine Serie mit Einzelterminen an", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const start = future(3);
    const res = await createEvent(admin, {
      kind: "KEGELABEND",
      title: "Kegelabend",
      date: start,
      time: "19:00",
      location: "Kegelbahn Zur Goldenen Kugel",
      recurrence: "ZWEIWOECHENTLICH",
      seriesEndDate: future(3 + 14 * 4),
    });
    expect(res.count).toBe(5);
    const rows = await getDb().select().from(events).where(eq(events.seriesId, res.seriesId!));
    expect(rows.every((r) => toHm(r.startsAt) === "19:00")).toBe(true);
  });

  it("jeden 2. Freitag im Monat – Regel wird gespeichert und beim Verlängern verwendet", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const startYear = new Date().getFullYear() + 1;
    const res = await createEvent(admin, {
      kind: "KEGELABEND", title: "Kegelabend", date: `${startYear}-01-01`, time: "19:00",
      recurrence: "MONATLICH_WOCHENTAG", monthWeek: "2", weekday: "5", seriesEndDate: `${startYear}-03-31`,
    });
    const dates = async () =>
      (await getDb().select().from(events).where(eq(events.seriesId, res.seriesId!))).map((e) => toYmd(e.startsAt)).sort();
    const first = await dates();
    expect(first).toHaveLength(3);
    // Alles Freitage, jeweils zwischen dem 8. und 14.
    expect(first.every((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 5 && Number(d.slice(8)) >= 8 && Number(d.slice(8)) <= 14)).toBe(true);

    await updateEvent(admin, res.eventId, { title: "Kegelabend", date: first[0], time: "19:00", seriesEndDate: `${startYear}-05-31` }, "SERIE");
    const extended = await dates();
    expect(extended).toHaveLength(5);
    expect(extended.every((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 5 && Number(d.slice(8)) >= 8 && Number(d.slice(8)) <= 14)).toBe(true);
  });

  it("Wochentag im Monat ohne Auswahl wird abgelehnt", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    await expect(
      createEvent(admin, { kind: "KEGELABEND", title: "K", date: future(1), time: "19:00", recurrence: "MONATLICH_WOCHENTAG" }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("einzelner Termin kann verschoben werden, ohne die Serie zu ändern", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const res = await createEvent(admin, {
      kind: "KEGELABEND", title: "Kegelabend", date: future(2), time: "19:00", recurrence: "WOECHENTLICH", seriesEndDate: future(30),
    });
    const all = await getDb().select().from(events).where(eq(events.seriesId, res.seriesId!));
    const second = all.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[1];

    await updateEvent(admin, second.id, { title: "Verschoben wegen Stadtfest", date: future(10), time: "20:00" }, "EINZELN");
    const moved = await getDb().query.events.findFirst({ where: eq(events.id, second.id) });
    expect(moved!.isDetached).toBe(true);
    expect(toHm(moved!.startsAt)).toBe("20:00");

    // Serienänderung überschreibt den abgekoppelten Termin nicht
    await updateEvent(admin, res.eventId, { title: "Kegelabend NEU", date: future(2), time: "18:30", seriesEndDate: future(30) }, "SERIE");
    const after = await getDb().select().from(events).where(eq(events.seriesId, res.seriesId!));
    const movedAfter = after.find((e) => e.id === second.id)!;
    expect(movedAfter.title).toBe("Verschoben wegen Stadtfest");
    expect(after.filter((e) => e.id !== second.id).every((e) => e.title === "Kegelabend NEU" && toHm(e.startsAt) === "18:30")).toBe(true);
  });

  it("Serie verlängern und verkürzen", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const start = future(1);
    const res = await createEvent(admin, {
      kind: "KEGELABEND", title: "K", date: start, time: "19:00", recurrence: "WOECHENTLICH", seriesEndDate: future(1 + 7 * 2),
    });
    expect(res.count).toBe(3);
    await updateEvent(admin, res.eventId, { title: "K", date: start, time: "19:00", seriesEndDate: future(1 + 7 * 5) }, "SERIE");
    expect((await getDb().select().from(events).where(eq(events.seriesId, res.seriesId!))).length).toBe(6);
    await updateEvent(admin, res.eventId, { title: "K", date: start, time: "19:00", seriesEndDate: future(1 + 7) }, "SERIE");
    expect((await getDb().select().from(events).where(eq(events.seriesId, res.seriesId!))).length).toBe(2);
  });

  it("„diesen und alle folgenden“ löschen", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const res = await createEvent(admin, {
      kind: "KEGELABEND", title: "K", date: future(1), time: "19:00", recurrence: "WOECHENTLICH", seriesEndDate: future(1 + 7 * 4),
    });
    const all = (await getDb().select().from(events).where(eq(events.seriesId, res.seriesId!))).sort(
      (a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
    );
    await deleteEvent(admin, all[2].id, "FOLGENDE");
    const left = await getDb().select().from(events).where(eq(events.seriesId, res.seriesId!));
    expect(left.map((e) => toYmd(e.startsAt)).sort()).toEqual([all[0], all[1]].map((e) => toYmd(e.startsAt)));
  });
});

describe("An- und Abmeldung", () => {
  it("Standard ist Zusage; Absage und Änderung der eigenen Rückmeldung", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"], firstName: "Admin" });
    const max = await createTestUser({ firstName: "Max" });
    const peter = await createTestUser({ firstName: "Peter" });
    await createTestUser({ firstName: "Klaus" });
    const { eventId } = await createEvent(admin, { kind: "KEGELABEND", title: "K", date: future(5), time: "19:00" });

    await setParticipation(max, eventId, "ZUGESAGT");
    await setParticipation(peter, eventId, "ABGESAGT");
    let o = await getParticipationOverview(CLUB, eventId);
    expect(o.zugesagt.map((p) => p.firstName).sort()).toEqual(["Admin", "Klaus", "Max"]);
    expect(o.abgesagt.map((p) => p.firstName)).toEqual(["Peter"]);
    expect((await getParticipationCounts(CLUB, [eventId])).get(eventId)).toEqual({ zugesagt: 3, abgesagt: 1 });

    await setParticipation(peter, eventId, "ZUGESAGT");
    o = await getParticipationOverview(CLUB, eventId);
    expect(o.zugesagt.length).toBe(4);
    expect(o.abgesagt.length).toBe(0);
    expect((await getParticipationCounts(CLUB, [eventId])).get(eventId)).toEqual({ zugesagt: 4, abgesagt: 0 });
  });

  it("passive Mitglieder zählen erst nach eigener Zusage; eigene Rückmeldung mit Standard", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const passiv = await createTestUser({ status: "PASSIV", firstName: "Passiv" });
    const { eventId } = await createEvent(admin, { kind: "KEGELABEND", title: "K", date: future(5), time: "19:00" });

    expect((await getMyParticipation(admin.id, [eventId])).get(eventId)).toEqual({ status: "ZUGESAGT", note: null });
    expect((await getMyParticipation(passiv.id, [eventId])).get(eventId)).toEqual({ status: null, note: null });
    expect((await getParticipationOverview(CLUB, eventId)).zugesagt.map((p) => p.firstName)).not.toContain("Passiv");

    await setParticipation(passiv, eventId, "ZUGESAGT");
    expect((await getParticipationOverview(CLUB, eventId)).zugesagt.map((p) => p.firstName)).toContain("Passiv");
  });

  it("Hinweis zur Rückmeldung wird gespeichert, geändert und geleert", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const max = await createTestUser({ firstName: "Max" });
    const { eventId } = await createEvent(admin, { kind: "KEGELABEND", title: "K", date: future(5), time: "19:00" });

    await setParticipation(max, eventId, "ZUGESAGT", "  komme 30 Min. später ");
    let o = await getParticipationOverview(CLUB, eventId);
    expect(o.zugesagt.find((p) => p.userId === max.id)?.note).toBe("komme 30 Min. später");
    expect((await getMyParticipation(max.id, [eventId])).get(eventId)).toEqual({ status: "ZUGESAGT", note: "komme 30 Min. später" });

    await setParticipation(max, eventId, "ABGESAGT", "Urlaub");
    // Admin ändert den Status – der Hinweis bleibt
    await setParticipationFor(admin, eventId, max.id, "ZUGESAGT");
    o = await getParticipationOverview(CLUB, eventId);
    expect(o.zugesagt.find((p) => p.userId === max.id)?.note).toBe("Urlaub");

    await setParticipation(max, eventId, "ZUGESAGT", "");
    expect((await getMyParticipation(max.id, [eventId])).get(eventId)?.note).toBeNull();

    await expect(setParticipation(max, eventId, "ZUGESAGT", "x".repeat(201))).rejects.toThrow(/höchstens 200/);
  });

  it("Abmeldung ist möglich", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const m = await createTestUser();
    const { eventId } = await createEvent(admin, { kind: "KEGELABEND", title: "K", date: future(5), time: "19:00" });
    await setParticipation(m, eventId, "ZUGESAGT");
    await setParticipation(m, eventId, "ABGESAGT");
    const o = await getParticipationOverview(CLUB, eventId);
    expect(o.abgesagt.map((p) => p.userId)).toContain(m.id);
  });

  it("Event-Anmeldung (Kegeltour) mit mehrtägigem Zeitraum", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const m = await createTestUser();
    const { eventId } = await createEvent(admin, {
      kind: "EVENT", eventType: "KEGELTOUR", title: "Kegeltour Sauerland", date: future(20), time: "08:00", endDate: future(22), endTime: "18:00",
    });
    await setParticipation(m, eventId, "ABGESAGT");
    const o = await getParticipationOverview(CLUB, eventId);
    expect(o.zugesagt.map((p) => p.userId)).toEqual([admin.id]);
    expect(o.abgesagt.map((p) => p.userId)).toEqual([m.id]);
  });

  it("keine Anmeldung zu abgesagten Terminen", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const m = await createTestUser();
    const { eventId } = await createEvent(admin, { kind: "EVENT", title: "Sommerfest", date: future(5), time: "15:00" });
    await setEventStatus(admin, eventId, "ABGESAGT");
    await expect(setParticipation(m, eventId, "ZUGESAGT")).rejects.toThrow(/abgesagt/);
  });

  it("Ende vor Beginn wird abgelehnt", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    await expect(
      createEvent(admin, { kind: "EVENT", title: "X", date: future(5), time: "15:00", endTime: "14:00" }),
    ).rejects.toThrow(/Ende/);
  });
});

describe("Zu-/Absagefrist", () => {
  async function eventInHours(hours: number, deadlineHours: number | null) {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const startsAt = new Date(Date.now() + hours * 3600000);
    const [row] = await getDb()
      .insert(events)
      .values({ clubId: CLUB, kind: "KEGELABEND", title: "Kegelabend", startsAt, rsvpDeadlineHours: deadlineHours })
      .returning({ id: events.id });
    return { admin, eventId: row.id };
  }

  it("Frist wird beim Anlegen gespeichert und an alle Serientermine vererbt", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const res = await createEvent(admin, {
      kind: "KEGELABEND", title: "Kegelabend", date: future(3), time: "19:00", recurrence: "WOECHENTLICH",
      seriesEndDate: future(3 + 7 * 2), rsvpDeadlineHours: "24",
    });
    const rows = await getDb().select().from(events).where(eq(events.seriesId, res.seriesId!));
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.rsvpDeadlineHours === 24)).toBe(true);
  });

  it("vor Fristende kann man zu- und absagen", async () => {
    const { eventId } = await eventInHours(48, 24);
    const m = await createTestUser();
    await setParticipation(m, eventId, "ZUGESAGT");
    await setParticipation(m, eventId, "ABGESAGT");
    expect((await getParticipationOverview(CLUB, eventId)).abgesagt.map((p) => p.userId)).toEqual([m.id]);
  });

  it("nach Fristende sind Mitglieder gesperrt, Admins nicht", async () => {
    const { admin, eventId } = await eventInHours(10, 24);
    const m = await createTestUser();
    await expect(setParticipation(m, eventId, "ABGESAGT")).rejects.toThrow(/Frist/);
    await setParticipation(admin, eventId, "ABGESAGT");
    expect((await getParticipationOverview(CLUB, eventId)).abgesagt.map((p) => p.userId)).toEqual([admin.id]);
  });

  it("ohne Frist bleibt alles wie bisher", async () => {
    const { eventId } = await eventInHours(1, null);
    const m = await createTestUser();
    await setParticipation(m, eventId, "ZUGESAGT");
  });

  it("ungültige Frist wird abgelehnt", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    await expect(
      createEvent(admin, { kind: "KEGELABEND", title: "X", date: future(5), time: "19:00", rsvpDeadlineHours: "-3" }),
    ).rejects.toThrow(/markierten Felder/);
  });
});

describe("Admin trägt Rückmeldungen für andere ein", () => {
  it("Admin kann nach Fristende für ein Mitglied zu- und absagen – Mitglieder nicht", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const m = await createTestUser();
    const other = await createTestUser();
    const [row] = await getDb()
      .insert(events)
      .values({ clubId: CLUB, kind: "KEGELABEND", title: "Kegelabend", startsAt: new Date(Date.now() + 2 * 3600000), rsvpDeadlineHours: 24 })
      .returning({ id: events.id });

    await setParticipationFor(admin, row.id, m.id, "ABGESAGT");
    expect((await getParticipationOverview(CLUB, row.id)).abgesagt.map((p) => p.userId)).toEqual([m.id]);
    await setParticipationFor(admin, row.id, m.id, "ZUGESAGT");
    expect((await getParticipationOverview(CLUB, row.id)).zugesagt.map((p) => p.userId)).toContain(m.id);
    expect((await getParticipationOverview(CLUB, row.id)).abgesagt).toEqual([]);

    await expect(setParticipationFor(other, row.id, m.id, "ZUGESAGT")).rejects.toThrow();
  });
});

describe("Anwesenheit mit Standard-Zusage", () => {
  it("ohne Absage zählt ein Kegelabend als besucht – aber erst ab Registrierung", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const m = await createTestUser();
    const neu = await createTestUser();
    const ago = (days: number) => new Date(Date.now() - days * 86400000);
    await getDb().update(users).set({ createdAt: ago(100) }).where(eq(users.id, m.id));
    await getDb().update(users).set({ createdAt: ago(100) }).where(eq(users.id, admin.id));
    const [, b] = await getDb()
      .insert(events)
      .values([
        { clubId: CLUB, kind: "KEGELABEND" as const, title: "A", startsAt: ago(30) },
        { clubId: CLUB, kind: "KEGELABEND" as const, title: "B", startsAt: ago(20) },
        { clubId: CLUB, kind: "KEGELABEND" as const, title: "C", startsAt: ago(10) },
      ])
      .returning({ id: events.id });
    await getDb().insert(eventParticipations).values({ eventId: b.id, userId: m.id, status: "ABGESAGT" });

    expect(await getEveningsAttended(CLUB, m.id)).toBe(2);
    expect(await getEveningsAttended(CLUB, neu.id)).toBe(0);
    expect((await listParticipationsOfUser(m.id, { past: true })).map((e) => e.title)).toEqual(["C", "A"]);
    const att = await getAttendance(CLUB);
    expect(att.evenings).toBe(3);
    expect(att.members.find((r) => r.userId === m.id)?.attended).toBe(2);
    expect(att.members.find((r) => r.userId === admin.id)?.attended).toBe(3);
    expect(att.members.find((r) => r.userId === neu.id)?.attended).toBe(0);
  });
});
