import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { clubs, images } from "@/server/db/schema";
import { getClubById, removeClubLogo, setClubLogo, updateClubAppearance } from "@/server/services/clubs";
import { accentStyle, withFeatures } from "@/lib/club-theme";
import { createTestClub, createTestUser, defaultClubId, truncateAll } from "./helpers";

beforeEach(truncateAll);

const png = (name: string) =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])], name, { type: "image/png" });
const logoFiles = () => ({ large: png("l.png"), small: png("s.png"), maskable: png("m.png") });
const all = { accentColor: "messing", cashEnabled: true, statsEnabled: true, eventsEnabled: true };

describe("Aussehen & Funktionen", () => {
  it("Admin setzt Farbe und Funktionen für den eigenen Club", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    await updateClubAppearance(admin, { ...all, accentColor: "tuerkis", cashEnabled: false });
    expect(await getClubById(admin.clubId)).toMatchObject({ accentColor: "tuerkis", cashEnabled: false, statsEnabled: true });
    await expect(updateClubAppearance(admin, { ...all, accentColor: "pink" })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("nur mit Recht „Einstellungen“ und nie für andere Clubs", async () => {
    const member = await createTestUser();
    await expect(updateClubAppearance(member, all)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const other = (await createTestClub("Club B")).id;
    const adminB = await createTestUser({ clubId: other, roles: ["ADMIN"] });
    await updateClubAppearance(adminB, { ...all, accentColor: "rose" });
    expect((await getClubById(await defaultClubId()))?.accentColor).toBe("messing");
  });

  it("ausgeschaltete Funktionen nehmen allen die passenden Rechte", () => {
    const kassenwart = { permissions: ["cash:view", "cash:manage", "stats:view", "penalties:manage"] as const };
    const user = { permissions: [...kassenwart.permissions] };
    expect(withFeatures(user, { cashEnabled: false, statsEnabled: true, eventsEnabled: true }).permissions).toEqual(["stats:view", "penalties:manage"]);
    expect(withFeatures(user, { cashEnabled: true, statsEnabled: false, eventsEnabled: false }).permissions).toEqual(["cash:view", "cash:manage", "penalties:manage"]);
    expect(withFeatures(user, { cashEnabled: true, statsEnabled: true, eventsEnabled: true })).toBe(user);
  });

  it("Farbe wird als CSS-Variablen gesetzt; Unbekanntes fällt auf Messing zurück", () => {
    expect(accentStyle("himmel")["--color-messing"]).toBe("#6aa6e0");
    expect(accentStyle("gibtsnicht")["--color-messing"]).toBe("#d8a23f");
  });
});

describe("Logo", () => {
  it("speichert drei Größen, ersetzt und entfernt alte Bilder", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    await setClubLogo(admin, logoFiles());
    const first = (await getClubById(admin.clubId))!.logo!;
    expect(new Set(Object.values(first)).size).toBe(3);

    await setClubLogo(admin, logoFiles());
    const second = (await getClubById(admin.clubId))!.logo!;
    const left = await getDb().select({ id: images.id }).from(images).where(eq(images.clubId, admin.clubId));
    expect(left.map((r) => r.id).sort()).toEqual(Object.values(second).sort());

    await removeClubLogo(admin);
    expect((await getClubById(admin.clubId))!.logo).toBeNull();
    expect(await getDb().select().from(images).where(eq(images.clubId, admin.clubId))).toEqual([]);
  });

  it("nur Bilder sind erlaubt und nur Admins dürfen", async () => {
    const admin = await createTestUser({ roles: ["ADMIN"] });
    const member = await createTestUser();
    await expect(setClubLogo(member, logoFiles())).rejects.toMatchObject({ code: "FORBIDDEN" });
    const text = new File(["<svg/>"], "x.svg", { type: "image/svg+xml" });
    await expect(setClubLogo(admin, { ...logoFiles(), large: text })).rejects.toThrow(/JPG/);
    expect((await getDb().select().from(clubs).where(eq(clubs.id, admin.clubId)))[0].logo).toBeNull();
  });
});

describe("Name der Handy-App", () => {
  it("kürzt sinnvoll", async () => {
    const { shortName } = await import("@/server/services/manifest");
    expect(shortName("Kegelclub")).toBe("Kegelclub");
    expect(shortName("KC Gut Holz Köln")).toBe("KC Gut Holz");
    expect(shortName("KC Kugelschaden")).toBe("Kugelschaden");
    expect(shortName("Kegelfreunde Musterstadt")).toBe("Kegelfreunde");
    expect(shortName("Supercalifragilistisch")).toBe("Supercalifragilistisch");
  });
});
