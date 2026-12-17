import { getClubBySlug } from "@/server/services/clubs";
import { clubManifest, manifestResponse } from "@/server/services/manifest";

export async function GET(_req: Request, { params }: { params: Promise<{ club: string }> }) {
  const club = await getClubBySlug((await params).club);
  if (!club || club.status !== "AKTIV") return new Response("Nicht gefunden", { status: 404 });
  return manifestResponse(clubManifest(club));
}

export const dynamic = "force-dynamic";
