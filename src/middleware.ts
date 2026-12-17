import { NextResponse, type NextRequest } from "next/server";
import { CLUB_HEADER, DEFAULT_CLUB_SLUG, LEGACY_ROUTES, isReservedSegment } from "@/lib/club-routes";

const LEGACY = new Set<string>(LEGACY_ROUTES);

/**
 * Ordnet jede Anfrage einem Club zu: `/<slug>/…` → Header `x-club-slug`, den Server-Code liest.
 * Alte Adressen ohne Club (Lesezeichen, installierte Handy-Apps) leiten auf den Standard-Club um.
 */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const first = pathname.split("/")[1] ?? "";

  if (pathname === "/" || LEGACY.has(first)) {
    const url = req.nextUrl.clone();
    url.pathname = pathname === "/" ? `/${DEFAULT_CLUB_SLUG}` : `/${DEFAULT_CLUB_SLUG}${pathname}`;
    url.search = search;
    // Server Actions (POST) nicht umleiten – alte Seiten laden nach dem Update ohnehin neu.
    return req.method === "GET" || req.method === "HEAD" ? NextResponse.redirect(url, 308) : NextResponse.next();
  }

  const headers = new Headers(req.headers);
  // Nie einen vom Browser mitgeschickten Wert übernehmen.
  headers.delete(CLUB_HEADER);
  if (first && !isReservedSegment(first)) headers.set(CLUB_HEADER, first);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Statische Dateien und Next-Interna überspringen
  matcher: ["/((?!_next/static|_next/image|icons/|sw\\.js|icon\\.svg|apple-icon\\.png|favicon\\.ico|manifest\\.webmanifest).*)"],
};
