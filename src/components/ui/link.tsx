"use client";

import NextLink from "next/link";
import { useParams } from "next/navigation";
import type { ComponentProps } from "react";
import { withClub } from "@/lib/club-routes";

/** Club-Kurzname aus der Adresse (`/<club>/…`), z. B. "kc-kugelschaden". */
export function useClubSlug(): string | null {
  const params = useParams<{ club?: string }>();
  return typeof params?.club === "string" ? params.club : null;
}

/** Macht aus einem app-internen Pfad wie "/strafen" den Pfad im aktuellen Club. */
export function useClubHref() {
  const slug = useClubSlug();
  return (path: string) => (slug ? withClub(slug, path) : path);
}

/**
 * Wie next/link, aber app-interne Pfade ("/strafen") zeigen automatisch in den aktuellen Club
 * ("/kc-kugelschaden/strafen"). Externe Adressen und /api/… bleiben unverändert.
 */
export default function Link({ href, ...props }: ComponentProps<typeof NextLink>) {
  const toClub = useClubHref();
  const target = typeof href === "string" && !href.startsWith("/api/") ? toClub(href) : href;
  return <NextLink href={target} {...props} />;
}
