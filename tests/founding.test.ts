import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { foundingCodes } from "@/server/db/schema";
import { authenticate, getUserBySessionToken, registerUser } from "@/server/services/auth";
import { createFoundingCode, foundClub, getClubBySlug, isFoundingCodeUsable, PENALTY_TEMPLATE, regenerateInviteCode } from "@/server/services/clubs";
import { listPenaltyTypes } from "@/server/services/penalties";
import { listRoles, loadPermissions } from "@/server/services/roles";
import { countPendingRegistrations } from "@/server/services/users";
import { createTestUser, defaultClubId, inviteCodeOf, truncateAll } from "./helpers";

beforeEach(async () => {
  await truncateAll();
  await getDb().delete(foundingCodes);
});

const founder = {
  clubName: "Gut Holz Musterstadt",
  clubSlug: "gut-holz",
  firstName: "Gerda",
  lastName: "Gründer",
  email: "gerda@demo.test",
  password: "SicheresPasswort1",
};

describe("Club gründen", () => {
  it("legt Club, Rollen, Strafkatalog und angemeldete Admin-Person an; Code ist danach verbraucht", async () => {
    const code = await createFoundingCode("für Gerda");
    expect(await isFoundingCodeUsable(code)).toBe(true);

    const founded = await foundClub(code, founder);
    const club = await getClubBySlug("gut-holz");
    expect(club).toMatchObject({ id: founded.clubId, name: "Gut Holz Musterstadt", status: "AKTIV" });

    const user = await getUserBySessionToken(founded.token);
    expect(user).toMatchObject({ clubId: founded.clubId, status: "AKTIV", email: "gerda@demo.test" });
    const perms = await loadPermissions(user!.id);
    expect(perms).toEqual(expect.arrayContaining(["members:manage", "penalties:manage", "settings:manage"]));

    expect((await listRoles(founded.clubId)).map((r) => r.key)).toEqual(["MITGLIED", "KASSENWART", "ADMIN"]);
    const catalog = await listPenaltyTypes(founded.clubId);
    expect(catalog.map((t) => t.name)).toEqual(PENALTY_TEMPLATE.map((t) => t.name));
    expect(catalog[0]).toMatchObject({ name: "Monatsbeitrag", amountCents: 1000 });

    expect(await isFoundingCodeUsable(code)).toBe(false);
    const [row] = await getDb().select().from(foundingCodes).where(eq(foundingCodes.code, code));
    expect(row.clubId).toBe(founded.clubId);
    await expect(foundClub(code, { ...founder, clubSlug: "zweiter" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("ohne gültigen Code geht nichts", async () => {
    await expect(foundClub("ausgedacht", founder)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const revoked = await createFoundingCode();
    await getDb().update(foundingCodes).set({ revokedAt: new Date() }).where(eq(foundingCodes.code, revoked));
    await expect(foundClub(revoked, founder)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await getClubBySlug("gut-holz")).toBeNull();
  });

  it("prüft Eingaben und belegte Links, ohne den Code zu verbrauchen", async () => {
    const code = await createFoundingCode();
    await expect(foundClub(code, { ...founder, clubSlug: "strafen", password: "kurz" })).rejects.toMatchObject({
      code: "VALIDATION",
      fieldErrors: { clubSlug: expect.any(String), password: expect.any(String) },
    });
    await expect(foundClub(code, { ...founder, clubSlug: "kc-kugelschaden" })).rejects.toMatchObject({
      code: "CONFLICT",
      fieldErrors: { clubSlug: expect.any(String) },
    });
    expect(await isFoundingCodeUsable(code)).toBe(true);
    await foundClub(code, founder);
  });

  it("dieselbe E-Mail darf einen eigenen Club gründen, ohne das bestehende Konto zu berühren", async () => {
    const existing = await createTestUser({ email: "gerda@demo.test" });
    const founded = await foundClub(await createFoundingCode(), founder);
    const fresh = await authenticate(founded.clubId, "gerda@demo.test", founder.password);
    expect((await getUserBySessionToken(fresh.token))?.id).not.toBe(existing.id);
  });
});

describe("Einladungslink", () => {
  it("nur mit aktuellem Code registrieren; neu erzeugen macht den alten ungültig", async () => {
    const club = await defaultClubId();
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const reg = { email: "neu@demo.test", password: "SicheresPasswort1", firstName: "Neu", lastName: "Ling" };

    await expect(registerUser(club, null, reg)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(registerUser(club, "falsch", reg)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const old = await inviteCodeOf(club);
    const fresh = await regenerateInviteCode(admin);
    expect(fresh).not.toBe(old);
    await expect(registerUser(club, old, reg)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await registerUser(club, fresh, reg);
    expect(await countPendingRegistrations(club)).toBe(1);
  });

  it("nur Admins dürfen den Link neu erzeugen", async () => {
    const member = await createTestUser();
    await expect(regenerateInviteCode(member)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
