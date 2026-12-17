import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { clubs, events as eventsTable } from "@/server/db/schema";
import { authenticate, createAdminResetLink, getUserBySessionToken, registerUser, requestPasswordReset, resetPassword } from "@/server/services/auth";
import { createClub, getClubBySlug } from "@/server/services/clubs";
import { isValidClubSlug, withClub, withoutClub } from "@/lib/club-routes";
import {
  createPenalty,
  deletePenalty,
  deletePenaltyType,
  getOpenTotalsByMember,
  getPenalty,
  getPenaltyStats,
  listPenalties,
  listPenaltyTypes,
  markAllPaidForMember,
  savePenaltyType,
  setPenaltyPaid,
  updatePenalty,
} from "@/server/services/penalties";
import {
  createEvent,
  deleteEvent,
  getEvent,
  getParticipationCounts,
  getParticipationOverview,
  listEvents,
  setEventStatus,
  setParticipation,
  setParticipationFor,
  updateEvent,
} from "@/server/services/events";
import { createCashEntry, deleteCashEntry, getAdvancesOfUser, getCashSummary, listCashEntries, listCredits } from "@/server/services/cash";
import { getMember, listMembers, setUserRoles, setUserStatus, updateEmail, updateProfile, countPendingRegistrations } from "@/server/services/users";
import { deleteRole, listRoles, loadPermissions, saveRole } from "@/server/services/roles";
import { getSettings, updateSettings } from "@/server/services/settings";
import { getAttendance, getEveningsAttended } from "@/server/services/stats";
import { createTestClub, createTestUser, defaultClubId, inviteCodeOf, TEST_PASSWORD, truncateAll } from "./helpers";

/*
 * Club-Trennung: Alles, was Club A tut oder sieht, darf Club B weder zeigen noch verändern.
 * Jede Funktion, die eine ID entgegennimmt, muss eine fremde ID wie eine unbekannte behandeln.
 */

beforeEach(truncateAll);

const NOT_FOUND = { code: "NOT_FOUND" };

async function twoClubs() {
  const a = await defaultClubId();
  const b = (await createTestClub("Club B")).id;
  const adminA = await createTestUser({ clubId: a, roles: ["ADMIN", "KASSENWART"], firstName: "AdminA" });
  const memberA = await createTestUser({ clubId: a, firstName: "MitgliedA" });
  const adminB = await createTestUser({ clubId: b, roles: ["ADMIN", "KASSENWART"], firstName: "AdminB" });
  const memberB = await createTestUser({ clubId: b, firstName: "MitgliedB" });
  return { a, b, adminA, memberA, adminB, memberB };
}

const penaltyInput = (userId: string, extra: object = {}) => ({
  userId,
  penaltyTypeId: null,
  customLabel: "Gosse",
  amountCents: 100,
  date: "2026-11-01",
  eventId: null,
  ...extra,
});

const eventInput = { kind: "KEGELABEND", title: "Kegeln", date: "2099-01-08", time: "19:00" };

describe("Clubs anlegen", () => {
  it("Kurzname im Link: gültige und reservierte Namen", () => {
    expect(isValidClubSlug("kc-kugelschaden")).toBe(true);
    expect(isValidClubSlug("alle9")).toBe(true);
    expect(isValidClubSlug("ab")).toBe(false);
    expect(isValidClubSlug("Gross")).toBe(false);
    expect(isValidClubSlug("-start")).toBe(false);
    expect(isValidClubSlug("a--b")).toBe(false);
    // alte Seiten und technische Pfade sind reserviert
    expect(isValidClubSlug("strafen")).toBe(false);
    expect(isValidClubSlug("api")).toBe(false);
    expect(isValidClubSlug("betreiber")).toBe(false);
  });

  it("Pfade im Club bauen und zurückrechnen", () => {
    expect(withClub("kc", "/")).toBe("/kc");
    expect(withClub("kc", "/strafen?ansicht=kasse")).toBe("/kc/strafen?ansicht=kasse");
    expect(withClub("kc", "/?x=1")).toBe("/kc?x=1");
    expect(withClub("kc", "https://example.org")).toBe("https://example.org");
    expect(withoutClub("kc", "/kc")).toBe("/");
    expect(withoutClub("kc", "/kc/termine/1")).toBe("/termine/1");
  });

  it("neuer Club startet mit den Standardrollen; Link muss frei sein", async () => {
    const id = await createClub({ slug: "neuer-club", name: "Neuer Club" });
    expect((await listRoles(id)).map((r) => r.key)).toEqual(["MITGLIED", "KASSENWART", "ADMIN"]);
    expect((await getClubBySlug("neuer-club"))?.name).toBe("Neuer Club");
    await expect(createClub({ slug: "neuer-club", name: "Nochmal" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createClub({ slug: "strafen", name: "X" })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("Club Nr. 1 aus der Migration hat die bisherigen Rollen", async () => {
    const roles = await listRoles(await defaultClubId());
    expect(roles.map((r) => r.key)).toEqual(expect.arrayContaining(["MITGLIED", "KASSENWART", "ADMIN"]));
  });
});

describe("Konten und Anmeldung", () => {
  it("dieselbe E-Mail darf in zwei Clubs je ein eigenes Konto haben", async () => {
    const { a, b } = await twoClubs();
    const inA = await createTestUser({ clubId: a, email: "doppelt@demo.test" });
    const inB = await createTestUser({ clubId: b, email: "doppelt@demo.test" });
    expect(inA.id).not.toBe(inB.id);

    const sessionA = await authenticate(a, "doppelt@demo.test", TEST_PASSWORD);
    expect((await getUserBySessionToken(sessionA.token))?.id).toBe(inA.id);
    const sessionB = await authenticate(b, "doppelt@demo.test", TEST_PASSWORD);
    expect((await getUserBySessionToken(sessionB.token))?.clubId).toBe(b);
  });

  it("Anmeldung nur im eigenen Club", async () => {
    const { b, memberA } = await twoClubs();
    await expect(authenticate(b, memberA.email, TEST_PASSWORD)).rejects.toThrow("E-Mail oder Passwort ist falsch.");
  });

  it("Registrierung landet im Club der Seite; gleiche E-Mail im anderen Club ist kein Konflikt", async () => {
    const { a, b, memberA } = await twoClubs();
    const reg = { email: memberA.email, password: "SicheresPasswort1", firstName: "Neu", lastName: "Mitglied" };
    await expect(registerUser(a, await inviteCodeOf(a), reg)).rejects.toMatchObject({ code: "CONFLICT" });
    // Code von Club A gilt nicht für Club B
    await expect(registerUser(b, await inviteCodeOf(a), reg)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await registerUser(b, await inviteCodeOf(b), reg);
    expect(await countPendingRegistrations(b)).toBe(1);
    expect(await countPendingRegistrations(a)).toBe(0);
  });

  it("Passwort-Links gelten nur im eigenen Club", async () => {
    const { a, b, adminA, memberA, memberB } = await twoClubs();
    const token = await requestPasswordReset({ id: a, slug: "kc-kugelschaden" }, memberA.email);
    await expect(resetPassword(b, token!, "GanzNeuesPasswort9")).rejects.toThrow(/ungültig/);
    await resetPassword(a, token!, "GanzNeuesPasswort9");

    expect(await requestPasswordReset({ id: b, slug: "b" }, memberA.email)).toBeNull();
    const url = await createAdminResetLink(adminA, memberA.id, "https://app.test");
    expect(url).toMatch(/^https:\/\/app\.test\/kc-kugelschaden\/passwort-zuruecksetzen\?token=/);
    await expect(createAdminResetLink(adminA, memberB.id)).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("Mitglieder, Rollen, Einstellungen", () => {
  it("Mitgliederlisten zeigen nur den eigenen Club", async () => {
    const { a, b, memberB } = await twoClubs();
    expect((await listMembers(a)).map((m) => m.firstName).sort()).toEqual(["AdminA", "MitgliedA"]);
    expect((await listMembers(b)).map((m) => m.firstName).sort()).toEqual(["AdminB", "MitgliedB"]);
    expect(await getMember(a, memberB.id)).toBeNull();
  });

  it("Admin kann Mitglieder anderer Clubs nicht ändern", async () => {
    const { adminA, memberB } = await twoClubs();
    await expect(setUserStatus(adminA, memberB.id, "INAKTIV")).rejects.toMatchObject(NOT_FOUND);
    await expect(setUserRoles(adminA, memberB.id, ["ADMIN"])).rejects.toMatchObject(NOT_FOUND);
    await expect(updateProfile(adminA, memberB.id, { firstName: "Gehackt", lastName: "X" })).rejects.toMatchObject(NOT_FOUND);
    await expect(updateEmail(adminA, memberB.id, "neu@demo.test")).rejects.toMatchObject(NOT_FOUND);
  });

  it("Rollen und Rechte sind pro Club getrennt", async () => {
    const { a, b, adminA, memberA, memberB } = await twoClubs();
    // Club A nimmt Mitgliedern das Recht, die Statistik zu sehen – Club B bleibt unberührt
    const memberRole = (await listRoles(a)).find((r) => r.key === "MITGLIED")!;
    await saveRole(adminA, "MITGLIED", { name: "Mitglied", permissions: memberRole.permissions.filter((p) => p !== "stats:view") });
    expect(await loadPermissions(memberA.id)).not.toContain("stats:view");
    expect(await loadPermissions(memberB.id)).toContain("stats:view");

    const key = await saveRole(adminA, null, { name: "Sportwart", permissions: ["events:manage"] });
    expect((await listRoles(a)).some((r) => r.key === key)).toBe(true);
    expect((await listRoles(b)).some((r) => r.key === key)).toBe(false);
    // Rolle aus Club A kann in Club B nicht vergeben werden
    const { adminB } = { adminB: await createTestUser({ clubId: b, roles: ["ADMIN"] }) };
    await setUserRoles(adminB, memberB.id, [key]);
    expect(await loadPermissions(memberB.id)).not.toContain("events:manage");
    await expect(deleteRole(adminB, key)).rejects.toMatchObject(NOT_FOUND);
  });

  it("Einstellungen und Vereinsname gelten nur für den eigenen Club", async () => {
    const { a, b, adminA } = await twoClubs();
    await updateSettings(adminA, { clubName: "Neuer Name A", defaultLocation: "Bahn 1", defaultTime: "20:00", defaultRsvpDeadlineHours: "" });
    expect(await getSettings(a)).toMatchObject({ clubName: "Neuer Name A", defaultLocation: "Bahn 1" });
    expect(await getSettings(b)).toMatchObject({ clubName: "Club B", defaultLocation: "" });
    const [row] = await getDb().select().from(clubs).where(eq(clubs.id, a));
    expect(row.name).toBe("Neuer Name A");
  });
});

describe("Strafen", () => {
  it("Kassenwart kann keine Strafen für fremde Mitglieder oder mit fremden Strafarten anlegen", async () => {
    const { adminA, adminB, memberB, memberA } = await twoClubs();
    await expect(createPenalty(adminA, penaltyInput(memberB.id))).rejects.toThrow(/Mitglied nicht gefunden/);
    const typeB = await savePenaltyType(adminB, null, { name: "Pudel", amountCents: 50, active: true });
    await expect(createPenalty(adminA, penaltyInput(memberA.id, { penaltyTypeId: typeB, customLabel: undefined, amountCents: null }))).rejects.toThrow(
      /Strafart nicht gefunden/,
    );
  });

  it("fremde Strafen lassen sich weder lesen noch ändern, bezahlen oder löschen", async () => {
    const { a, adminA, adminB, memberA, memberB } = await twoClubs();
    const idB = await createPenalty(adminB, penaltyInput(memberB.id));
    await createPenalty(adminA, penaltyInput(memberA.id));

    expect(await getPenalty(a, idB)).toBeUndefined();
    await expect(updatePenalty(adminA, idB, penaltyInput(memberA.id))).rejects.toMatchObject(NOT_FOUND);
    await setPenaltyPaid(adminA, idB, true);
    await deletePenalty(adminA, idB);
    expect(await markAllPaidForMember(adminA, memberB.id)).toBe(0);

    const [stillThere] = await listPenalties(adminB);
    expect(stillThere).toMatchObject({ id: idB, paidAt: null });

    expect((await listPenalties(adminA)).map((p) => p.userId)).toEqual([memberA.id]);
    expect((await listPenalties(adminA, { userId: memberB.id })).length).toBe(0);
    expect((await getOpenTotalsByMember(adminA)).map((t) => t.userId)).toEqual([memberA.id]);
    const stats = await getPenaltyStats(adminA);
    expect(stats.totalCount).toBe(1);
    expect(stats.members.map((m) => m.userId)).toEqual([memberA.id]);
  });

  it("Strafkatalog ist pro Club", async () => {
    const { a, b, adminA, adminB } = await twoClubs();
    const typeA = await savePenaltyType(adminA, null, { name: "Gosse", amountCents: 50, active: true });
    expect((await listPenaltyTypes(a)).map((t) => t.name)).toEqual(["Gosse"]);
    expect(await listPenaltyTypes(b)).toEqual([]);
    await expect(savePenaltyType(adminB, typeA, { name: "Geändert", amountCents: 1, active: true })).rejects.toMatchObject(NOT_FOUND);
    await expect(deletePenaltyType(adminB, typeA)).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("Termine", () => {
  it("Termine anderer Clubs sind unsichtbar und unveränderlich", async () => {
    const { a, b, adminA, adminB, memberB } = await twoClubs();
    const { eventId } = await createEvent(adminA, eventInput);

    expect((await listEvents(a)).map((e) => e.id)).toEqual([eventId]);
    expect(await listEvents(b)).toEqual([]);
    expect(await getEvent(b, eventId)).toBeNull();

    await expect(updateEvent(adminB, eventId, { ...eventInput, title: "Gehackt" })).rejects.toMatchObject(NOT_FOUND);
    await expect(setEventStatus(adminB, eventId, "ABGESAGT")).rejects.toMatchObject(NOT_FOUND);
    await expect(deleteEvent(adminB, eventId)).rejects.toMatchObject(NOT_FOUND);
    await expect(setParticipation(memberB, eventId, "ABGESAGT")).rejects.toMatchObject(NOT_FOUND);
    await expect(setParticipationFor(adminB, eventId, memberB.id, "ABGESAGT")).rejects.toMatchObject(NOT_FOUND);
    expect((await getEvent(a, eventId))?.title).toBe("Kegeln");
  });

  it("Admin kann keine Rückmeldung für Mitglieder anderer Clubs eintragen", async () => {
    const { adminA, memberB } = await twoClubs();
    const { eventId } = await createEvent(adminA, eventInput);
    await expect(setParticipationFor(adminA, eventId, memberB.id, "ABGESAGT")).rejects.toMatchObject(NOT_FOUND);
  });

  it("Zu-/Absagen und Anwesenheit zählen nur Mitglieder des eigenen Clubs", async () => {
    const { a, b, adminA, memberA } = await twoClubs();
    const { eventId } = await createEvent(adminA, eventInput);
    await setParticipation(memberA, eventId, "ABGESAGT");

    const overview = await getParticipationOverview(a, eventId);
    expect(overview.zugesagt.map((p) => p.firstName)).toEqual(["AdminA"]);
    expect(overview.abgesagt.map((p) => p.firstName)).toEqual(["MitgliedA"]);
    expect((await getParticipationCounts(a, [eventId])).get(eventId)).toEqual({ zugesagt: 1, abgesagt: 1 });

    // Vergangener Kegelabend in Club A zählt nicht für Mitglieder von Club B
    const past = new Date(Date.now() - 7 * 86400000);
    await getDb().insert(eventsTable).values({ clubId: a, kind: "KEGELABEND", title: "Alt", startsAt: past });
    const ancient = new Date(Date.now() - 30 * 86400000);
    const { memberB } = { memberB: await createTestUser({ clubId: b }) };
    await getDb().execute(`update users set created_at = '${ancient.toISOString()}'`);
    expect(await getEveningsAttended(a, adminA.id)).toBe(1);
    expect(await getEveningsAttended(b, memberB.id)).toBe(0);
    expect((await getAttendance(b)).evenings).toBe(0);
    expect((await getAttendance(a)).members.find((m) => m.userId === adminA.id)?.attended).toBe(1);
  });
});

describe("Kasse", () => {
  it("Kassenstand, Kassenbuch und Guthaben sind pro Club", async () => {
    const { adminA, adminB, memberA, memberB } = await twoClubs();
    await createCashEntry(adminA, { kind: "EINNAHME", amountCents: 1000, description: "Spende", date: "2026-11-01", paidByUserId: null });
    const idB = await createCashEntry(adminB, { kind: "AUSGABE", amountCents: 500, description: "Runde", date: "2026-11-01", paidByUserId: memberB.id });

    expect((await getCashSummary(adminA)).balanceCents).toBe(1000);
    expect(await getCashSummary(adminB)).toMatchObject({ balanceCents: 0, advancedCents: 500 });
    expect((await listCashEntries(adminA)).map((e) => e.description)).toEqual(["Spende"]);
    expect(await listCredits(adminA)).toEqual([]);

    await expect(deleteCashEntry(adminA, idB)).rejects.toMatchObject(NOT_FOUND);
    await expect(getAdvancesOfUser(adminA, memberB.id)).rejects.toMatchObject(NOT_FOUND);
    await expect(
      createCashEntry(adminA, { kind: "AUSGABE", amountCents: 100, description: "x", date: "2026-11-01", paidByUserId: memberB.id }),
    ).rejects.toThrow(/Mitglied nicht gefunden/);
    expect((await getAdvancesOfUser(memberA, memberA.id)).creditCents).toBe(0);
  });
});
