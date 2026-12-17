import type { Club } from "@/server/db/schema";
import { PinDiamond } from "@/components/ui/pin-diamond";
import { cn } from "@/components/ui/cn";

/** Öffentliche Adresse eines Logo-Bildes (Logos sind auch vor der Anmeldung sichtbar). */
export function logoUrl(imageId: string) {
  return `/api/logo/${imageId}`;
}

/** Club-Logo oder – ohne eigenes Logo – das Kegel-Motiv. */
export function ClubLogo({ club, className }: { club: Pick<Club, "logo" | "name">; className?: string }) {
  if (!club.logo) return <PinDiamond className={className} />;
  // eslint-disable-next-line @next/next/no-img-element -- kleines, bereits verkleinertes Bild aus der eigenen API
  return <img src={logoUrl(club.logo.large)} alt="" className={cn("rounded-lg object-contain", className)} />;
}
