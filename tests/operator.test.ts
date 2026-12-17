import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { cashEntries, clubs, foundingCodes, images, penalties, users } from "@/server/db/schema";
import { authenticate, resetPassword } from "@/server/services/auth";
import { foundClub, getClubById, isFoundingCodeUsable } from "@/server/services/clubs";
import { createCashEntry } from "@/server/services/cash";
import { createPenalty, savePenaltyType } from "@/server/services/penalties";
import {
  authenticateOperator,
  completeOperatorSetup,
  createAdminEmergencyLink,
  createFoundingLink,
  createOperatorSetupToken,
  deleteClub,
  getOperatorBySessionToken,
  listClubAdmins,
  listClubsOverview,
  listFoundingCodes,
  revokeFoundingCode,
  setClubStatus,
  type OperatorActor,
} from "@/server/services/operator";
import { createTestClub, createTestUser, defaultClubId, TEST_PASSWORD, truncateAll } from "./helpers";

beforeEach(truncateAll);

async function operator(): Promise<OperatorActor> {
  const s = await completeOperatorSetup(await createOperatorSetupToken("betreiber@demo.test"), "BetreiberPasswort1");
  return { operatorId: (await getOperatorBySessionToken(s.token))!.id };
}

describe("Betreiber-Zugang", () => {
  it("einrichten per Link, danach anmelden; Link nur einmal nutzbar", async () => {
    await expect(createOperatorSetupToken("betreiber")).rejects.toThrow(/E-Mail/);
    const token = await createOperatorSetupToken("Betreiber@Demo.test");
    await expect(completeOperatorSetup(token, "kurz")).rejects.toMatchObject({ code: "VALIDATION" });
    const session = await completeOperatorSetup(token, "BetreiberPasswort1");
    expect((await getOperatorBySessionToken(session.token))?.username).toBe("betreiber@demo.test");
    await expect(completeOperatorSetup(token, "NochEinPasswort1")).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(authenticateOperator("betreiber@demo.test", "falschfalsch1")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const login = await authenticateOperator("betreiber@demo.test", "BetreiberPasswort1");
    expect(await getOperatorBySessionToken(login.token)).toBeTruthy();
  });

  it("neuer Link setzt das Passwort zurück und beendet alte Sitzungen", async () => {
    const first = await completeOperatorSetup(await createOperatorSetupToken("betreiber@demo.test"), "BetreiberPasswort1");
    await completeOperatorSetup(await createOperatorSetupToken("betreiber@demo.test"), "NeuesPasswort123");
    expect(await getOperatorBySessionToken(first.token)).toBeNull();
    await expect(authenticateOperator("betreiber@demo.test", "BetreiberPasswort1")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await authenticateOperator("betreiber@demo.test", "NeuesPasswort123");
  });

  it("ein Club-Konto ist kein Betreiber-Zugang", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    await expect(authenticateOperator(admin.email, TEST_PASSWORD)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("Clubs verwalten", () => {
  it("Übersicht zeigt nur Kennzahlen", async () => {
    const op = await operator();
    const b = (await createTestClub("Club B")).id;
    await createTestUser({ clubId: b });
    await createTestUser({ clubId: b, status: "AUSSTEHEND" });
    const m = await createTestUser();
    await authenticate(m.clubId, m.email, TEST_PASSWORD);

    const list = await listClubsOverview(op);
    expect(list.map((c) => c.slug)[0]).toBe("kc-kugelschaden");
    expect(list.find((c) => c.id === b)).toMatchObject({ members: 1, pending: 1, lastActivity: null });
    expect(list.find((c) => c.id === m.clubId)?.lastActivity).toBeInstanceOf(Date);
    expect(Object.keys(list[0]).sort()).toEqual(["createdAt", "id", "lastActivity", "members", "name", "pending", "slug", "status"]);
  });

  it("gesperrter Club: keine Anmeldung, nach Entsperren wieder", async () => {
    const op = await operator();
    const m = await createTestUser();
    await setClubStatus(op, m.clubId, "GESPERRT");
    await expect(authenticate(m.clubId, m.email, TEST_PASSWORD)).rejects.toThrow(/gesperrt/);
    await setClubStatus(op, m.clubId, "AKTIV");
    await authenticate(m.clubId, m.email, TEST_PASSWORD);
  });

  it("löschen nur mit richtigem Link-Namen; entfernt alle Daten des Clubs, andere bleiben", async () => {
    const op = await operator();
    const code = await createFoundingLink(op, "Test");
    const founded = await foundClub(code, {
      clubName: "Weg Damit",
      clubSlug: "weg-damit",
      firstName: "Willi",
      lastName: "Weg",
      email: "willi@demo.test",
      password: "SicheresPasswort1",
    });
    const willi = (await getDb().select().from(users).where(eq(users.clubId, founded.clubId)))[0];
    const actor = { id: willi.id, clubId: founded.clubId, permissions: ["penalties:manage", "penalty-catalog:manage", "cash:manage", "penalties:view-all"] as const };
    const typeId = await savePenaltyType({ ...actor, permissions: [...actor.permissions] }, null, { name: "X", amountCents: 1, active: true });
    await createPenalty({ ...actor, permissions: [...actor.permissions] }, { userId: willi.id, penaltyTypeId: typeId, amountCents: null, date: "2026-11-01", eventId: null });
    await createCashEntry({ ...actor, permissions: [...actor.permissions] }, { kind: "AUSGABE", amountCents: 100, description: "Runde", date: "2026-11-01", paidByUserId: willi.id });
    const keep = await createTestUser();

    await expect(deleteClub(op, founded.clubId, "falsch")).rejects.toMatchObject({ code: "VALIDATION" });
    await deleteClub(op, founded.clubId, "weg-damit");

    expect(await getClubById(founded.clubId)).toBeNull();
    for (const t of [users, penalties, cashEntries, images]) {
      expect(await getDb().select().from(t).where(eq(t.clubId, founded.clubId))).toEqual([]);
    }
    expect((await getDb().select().from(foundingCodes).where(eq(foundingCodes.code, code)))[0].clubId).toBeNull();
    expect(await getDb().select().from(users).where(eq(users.id, keep.id))).toHaveLength(1);
    expect(await getDb().select().from(clubs).where(eq(clubs.id, await defaultClubId()))).toHaveLength(1);
  });
});

describe("Gründungslinks und Notfall", () => {
  it("erzeugen, auflisten, widerrufen", async () => {
    const op = await operator();
    const code = await createFoundingLink(op, "für Hans");
    expect((await listFoundingCodes(op))[0]).toMatchObject({ code, note: "für Hans", usedAt: null });
    await revokeFoundingCode(op, code);
    expect(await isFoundingCodeUsable(code)).toBe(false);
  });

  it("Notfall-Link nur für Admins des Clubs; setzt das Passwort im richtigen Club", async () => {
    const op = await operator();
    const admin = await createTestUser({ roles: ["ADMIN"], firstName: "Anna" });
    const member = await createTestUser();
    const other = (await createTestClub("Club B")).id;

    expect((await listClubAdmins(op, admin.clubId)).map((a) => a.id)).toEqual([admin.id]);
    await expect(createAdminEmergencyLink(op, admin.clubId, member.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createAdminEmergencyLink(op, other, admin.id)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const url = await createAdminEmergencyLink(op, admin.clubId, admin.id, "https://app.test");
    expect(url).toMatch(/^https:\/\/app\.test\/kc-kugelschaden\/passwort-zuruecksetzen\?token=/);
    const token = new URL(url).searchParams.get("token")!;
    await expect(resetPassword(other, token, "GanzNeuesPasswort9")).rejects.toThrow();
    await resetPassword(admin.clubId, token, "GanzNeuesPasswort9");
    await authenticate(admin.clubId, admin.email, "GanzNeuesPasswort9");
  });
});
