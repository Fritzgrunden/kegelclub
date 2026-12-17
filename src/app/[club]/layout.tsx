import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import { notFound } from "next/navigation";
import { accentStyle } from "@/lib/club-theme";
import { getClubBySlug } from "@/server/services/clubs";
import { logoUrl } from "@/components/clubs/club-logo";

export async function generateMetadata({ params }: { params: Promise<{ club: string }> }): Promise<Metadata> {
  const club = await getClubBySlug((await params).club);
  if (!club) return {};
  return {
    title: { default: club.name, template: `%s · ${club.name}` },
    manifest: `/${club.slug}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: club.name, statusBarStyle: "black-translucent" },
    ...(club.logo && {
      icons: { icon: [{ url: logoUrl(club.logo.small), type: "image/png" }], apple: [{ url: logoUrl(club.logo.maskable) }] },
    }),
  };
}

/** Rahmen für alle Seiten eines Clubs: setzt die Akzentfarbe des Clubs. */
export default async function ClubLayout({ children, params }: { children: ReactNode; params: Promise<{ club: string }> }) {
  const club = await getClubBySlug((await params).club);
  if (!club) notFound();
  return (
    <div style={accentStyle(club.accentColor) as CSSProperties} className="contents">
      {children}
    </div>
  );
}
