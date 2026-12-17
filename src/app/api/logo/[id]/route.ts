import { sql } from "drizzle-orm";
import { db } from "@/server/db";
import { clubs } from "@/server/db/schema";
import { getImage } from "@/server/services/images";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Liefert Club-Logos öffentlich aus (Anmeldeseite, Handy-Symbol). Andere Bilder bleiben privat:
 * Ausgeliefert wird nur, was ein Club gerade als Logo eingetragen hat.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new Response("Nicht gefunden", { status: 404 });
  const owner = await db
    .select({ id: clubs.id })
    .from(clubs)
    .where(sql`${clubs.status} = 'AKTIV' and (${clubs.logo}->>'large' = ${id} or ${clubs.logo}->>'small' = ${id} or ${clubs.logo}->>'maskable' = ${id})`)
    .limit(1);
  const image = owner.length ? await getImage(id) : null;
  if (!image || image.clubId !== owner[0].id) return new Response("Nicht gefunden", { status: 404 });
  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.mimeType,
      "Content-Length": String(image.data.length),
      // Neues Logo = neue Bild-ID, deshalb darf lange zwischengespeichert werden.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}

export const dynamic = "force-dynamic";
