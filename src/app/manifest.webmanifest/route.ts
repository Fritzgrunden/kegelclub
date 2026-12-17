import { DEFAULT_CLUB_SLUG } from "@/lib/club-routes";
import { getClubBySlug } from "@/server/services/clubs";
import { clubManifest, manifestResponse } from "@/server/services/manifest";

/** Für vor der Umstellung installierte Handy-Apps: Manifest von Club Nr. 1. */
export async function GET() {
  const club = await getClubBySlug(DEFAULT_CLUB_SLUG);
  if (!club) return new Response("Nicht gefunden", { status: 404 });
  return manifestResponse(clubManifest(club));
}

export const dynamic = "force-dynamic";
