import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { NotFoundError } from "@/lib/errors";

/*
 * Club-Trennung: IDs aus Formularen oder Adressen könnten zu einem anderen Club gehören.
 * Jeder Service prüft deshalb, dass ein angesprochenes Mitglied (bzw. Termin, Strafe …) im Club
 * des Handelnden liegt – sonst „nicht gefunden“, damit nicht einmal die Existenz verraten wird.
 */

/** Mitglied muss zum Club gehören; liefert Status und Erstellungsdatum für weitere Prüfungen. */
export async function requireUserInClub(clubId: string, userId: string, message = "Mitglied nicht gefunden.") {
  const user = await db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.clubId, clubId)),
    columns: { id: true, status: true, createdAt: true },
  });
  if (!user) throw new NotFoundError(message);
  return user;
}
