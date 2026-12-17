import "server-only";
import type { MetadataRoute } from "next";
import type { Club } from "@/server/db/schema";
import { DEFAULT_CLUB_SLUG } from "@/lib/club-routes";

const logoUrl = (id: string) => `/api/logo/${id}`;

/** Name unter dem Handy-Symbol: ganze Wörter bis ca. 14 Zeichen („KC Gut Holz Köln“ → „KC Gut Holz“); sonst kürzt das Handy selbst. */
export function shortName(name: string, max = 14) {
  if (name.length <= max) return name;
  let out = "";
  for (const word of name.split(/\s+/)) {
    const next = out ? `${out} ${word}` : word;
    if (next.length > max) break;
    out = next;
  }
  if (out.length >= 6) return out;
  // Kürzel wie „KC“ allein sagt nichts: lieber den Rest des Namens („KC Kugelschaden“ → „Kugelschaden“).
  const rest = name.split(/\s+/).slice(1).join(" ");
  if (rest && rest.length <= max) return rest;
  return name;
}

/** Web-App-Manifest pro Club: eigener Name, eigenes Symbol, Start direkt im Club. */
export function clubManifest(club: Pick<Club, "slug" | "name" | "logo">): MetadataRoute.Manifest {
  const icons: MetadataRoute.Manifest["icons"] = club.logo
    ? [
        { src: logoUrl(club.logo.small), sizes: "192x192", type: "image/png" },
        { src: logoUrl(club.logo.large), sizes: "512x512", type: "image/png" },
        { src: logoUrl(club.logo.maskable), sizes: "512x512", type: "image/png", purpose: "maskable" },
      ]
    : [
        { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ];
  return {
    // Club Nr. 1 behält die bisherige Kennung, damit schon installierte Handy-Apps sich aktualisieren.
    id: club.slug === DEFAULT_CLUB_SLUG ? "/" : `/${club.slug}`,
    name: club.name,
    short_name: shortName(club.name),
    lang: "de",
    start_url: `/${club.slug}`,
    display: "standalone",
    background_color: "#1d1510",
    theme_color: "#1d1510",
    icons,
  };
}

export function manifestResponse(manifest: MetadataRoute.Manifest) {
  return Response.json(manifest, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=0, must-revalidate" } });
}
