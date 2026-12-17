import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { events, pushSubscriptions } from "@/server/db/schema";
import { setEventStatus, setParticipation } from "@/server/services/events";
import { addDaysYmd, toYmd, zonedToUtc } from "@/lib/dates";
import { createPenalty, savePenaltyType } from "@/server/services/penalties";
import { notifyNewRegistration, notifyPenaltyCreated, sendEventReminders } from "@/server/services/notifications";
import { removeSubscription, saveSubscription, sendPushToUsers, setPushSenderForTests } from "@/server/services/push";
import { createTestUser, defaultClubId, truncateAll } from "./helpers";

interface Sent {
  endpoint: string;
  payload: { title: string; body: string; url?: string };
}

let sent: Sent[] = [];
let CLUB = "";
let responseStatus = 201;

beforeEach(async () => {
  await truncateAll();
  CLUB = await defaultClubId();
  sent = [];
  responseStatus = 201;
  setPushSenderForTests(async (sub, payload) => {
    sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
    return responseStatus;
  });
});

afterAll(() => setPushSenderForTests(null));

let deviceCounter = 0;
async function subscribe(userId: string) {
  const endpoint = `https://push.example.test/geraet-${++deviceCounter}`;
  await saveSubscription(userId, { endpoint, keys: { p256dh: "schluessel", auth: "geheim" } });
  return endpoint;
}

describe("Push-Abos", () => {
  it("speichert Abos und lehnt ungültige ab", async () => {
    const peter = await createTestUser();
    await subscribe(peter.id);
    await expect(saveSubscription(peter.id, { endpoint: "kein-link", keys: {} })).rejects.toThrow("Ungültiges Push-Abo");
    expect(await getDb().select().from(pushSubscriptions)).toHaveLength(1);
  });

  it("ein Gerät wechselt den Besitzer, wenn sich jemand anderes darauf anmeldet", async () => {
    const peter = await createTestUser();
    const max = await createTestUser();
    const endpoint = await subscribe(peter.id);
    await saveSubscription(max.id, { endpoint, keys: { p256dh: "neu", auth: "neu" } });

    await sendPushToUsers([peter.id], { title: "x", body: "y" });
    expect(sent).toHaveLength(0);
    await sendPushToUsers([max.id], { title: "x", body: "y" });
    expect(sent).toHaveLength(1);
  });

  it("man kann nur eigene Abos entfernen", async () => {
    const peter = await createTestUser();
    const max = await createTestUser();
    const endpoint = await subscribe(peter.id);
    await removeSubscription(max.id, endpoint);
    expect(await getDb().select().from(pushSubscriptions)).toHaveLength(1);
    await removeSubscription(peter.id, endpoint);
    expect(await getDb().select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("abgelaufene Abos (HTTP 410) werden automatisch gelöscht", async () => {
    const peter = await createTestUser();
    await subscribe(peter.id);
    responseStatus = 410;
    expect(await sendPushToUsers([peter.id], { title: "x", body: "y" })).toBe(0);
    expect(await getDb().select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("ein fehlerhafter Push-Dienst bricht nichts ab", async () => {
    const peter = await createTestUser();
    await subscribe(peter.id);
    setPushSenderForTests(async () => {
      throw new Error("Netzwerk weg");
    });
    await expect(sendPushToUsers([peter.id], { title: "x", body: "y" })).resolves.toBe(0);
  });
});

describe("Benachrichtigungen", () => {
  it("neue Registrierung geht an alle aktiven Admins – nicht an Mitglieder oder deaktivierte Admins", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const exAdmin = await createTestUser({ roles: ["ADMIN"], status: "INAKTIV" });
    const mitglied = await createTestUser();
    const neu = await createTestUser({ status: "AUSSTEHEND", firstName: "Neuling" });
    const adminDevice = await subscribe(admin.id);
    await subscribe(exAdmin.id);
    await subscribe(mitglied.id);

    await notifyNewRegistration(neu.id);

    expect(sent).toHaveLength(1);
    expect(sent[0].endpoint).toBe(adminDevice);
    expect(sent[0].payload).toMatchObject({ title: "Neue Registrierung", url: "/kc-kugelschaden/verwaltung" });
    expect(sent[0].payload.body).toContain("Neuling");
  });

  it("neue Strafe geht nur an das bestrafte Mitglied – mit Strafart und Betrag", async () => {
    const kassenwart = await createTestUser({ roles: ["KASSENWART"] });
    const peter = await createTestUser();
    const max = await createTestUser();
    const peterDevice = await subscribe(peter.id);
    await subscribe(max.id);
    await subscribe(kassenwart.id);
    const typeId = await savePenaltyType(kassenwart, null, { name: "Pumpe", amountCents: 50, active: true });

    const penaltyId = await createPenalty(kassenwart, {
      userId: peter.id,
      penaltyTypeId: typeId,
      amountCents: null,
      date: "2026-10-12",
      eventId: null,
    });
    await notifyPenaltyCreated(penaltyId);

    expect(sent).toHaveLength(1);
    expect(sent[0].endpoint).toBe(peterDevice);
    expect(sent[0].payload).toMatchObject({ title: "Neue Strafe", url: "/kc-kugelschaden/strafen" });
    expect(sent[0].payload.body).toMatch(/^Pumpe: 0,50\s€$/);
  });

  it("alle Geräte eines Mitglieds werden benachrichtigt", async () => {
    const kassenwart = await createTestUser({ roles: ["KASSENWART"] });
    const peter = await createTestUser();
    await subscribe(peter.id);
    await subscribe(peter.id);
    const penaltyId = await createPenalty(kassenwart, {
      userId: peter.id,
      penaltyTypeId: null,
      customLabel: "Handy am Tisch",
      amountCents: 100,
      date: "2026-10-12",
      eventId: null,
    });
    await notifyPenaltyCreated(penaltyId);
    expect(sent).toHaveLength(2);
    expect(sent[0].payload.body).toContain("Handy am Tisch");
  });
});

describe("Erinnerung am Vortag", () => {
  /** Termin morgen um 19:00 Uhr (Vereinszeit), Erinnerung läuft heute um 18:00 Uhr. */
  const runAt = zonedToUtc(addDaysYmd(toYmd(new Date()), 0), "18:00");
  async function tomorrowEvening(deadlineHours: number | null = null, time = "19:00") {
    const [row] = await getDb()
      .insert(events)
      .values({
        clubId: CLUB,
        kind: "KEGELABEND",
        title: "Kegelabend",
        location: "Zur Kugel",
        startsAt: zonedToUtc(addDaysYmd(toYmd(runAt), 1), time),
        rsvpDeadlineHours: deadlineHours,
      })
      .returning({ id: events.id });
    return row.id;
  }

  it("erinnert aktive Mitglieder, die nicht abgesagt haben – und nur einmal", async () => {
    const ohne = await createTestUser({ firstName: "Ohne" });
    const zugesagt = await createTestUser();
    const abgesagt = await createTestUser();
    const passiv = await createTestUser({ status: "PASSIV" });
    const eOhne = await subscribe(ohne.id);
    const eZugesagt = await subscribe(zugesagt.id);
    await subscribe(abgesagt.id);
    await subscribe(passiv.id);
    const eventId = await tomorrowEvening(12);
    await setParticipation(zugesagt, eventId, "ZUGESAGT");
    await setParticipation(abgesagt, eventId, "ABGESAGT");

    const res = await sendEventReminders(runAt);
    expect(res).toMatchObject({ events: 1, reminded: 1, notified: 2 });
    expect(sent.map((s) => s.endpoint).sort()).toEqual([eOhne, eZugesagt].sort());
    expect(sent[0].payload.title).toBe("Morgen: Kegelabend");
    expect(sent[0].payload.body).toMatch(/19:00 Uhr · Zur Kugel – du bist dabei\. Falls nicht, sag bitte ab \(bis .*07:00 Uhr\)\./);
    expect(sent[0].payload.url).toBe(`/kc-kugelschaden/termine/${eventId}`);

    sent = [];
    await sendEventReminders(runAt);
    expect(sent).toHaveLength(0);
  });

  it("keine Erinnerung, wenn die Frist schon abgelaufen ist, für abgesagte Termine oder Termine übermorgen", async () => {
    const m = await createTestUser();
    await subscribe(m.id);
    const admin = await createTestUser({ roles: ["ADMIN"] });
    await tomorrowEvening(48);
    const cancelled = await tomorrowEvening(null, "20:00");
    await setEventStatus(admin, cancelled, "ABGESAGT");
    await getDb().insert(events).values({ clubId: CLUB, kind: "KEGELABEND", title: "Später", startsAt: zonedToUtc(addDaysYmd(toYmd(runAt), 2), "19:00") });

    await sendEventReminders(runAt);
    expect(sent).toHaveLength(0);
  });
});
