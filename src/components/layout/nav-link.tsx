"use client";

import Link, { useClubSlug } from "@/components/ui/link";
import { withoutClub } from "@/lib/club-routes";
import { usePathname } from "next/navigation";
import {
  CalendarDays, CircleDot, CircleUser, Ellipsis, Gavel, House, PartyPopper, Settings, Trophy, Users, Wallet,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { IconName } from "./nav-items";

const ICONS = { House, CircleDot, CalendarDays, Ellipsis, PartyPopper, Users, Trophy, Gavel, Wallet, CircleUser, Settings };

/** Unterseiten, die in der mobilen Tab-Leiste zu einem Reiter gehören. */
const TAB_ALIASES: Record<string, string[]> = {
  "/kegelabende": ["/kegelabende", "/termine"],
  "/strafen": ["/strafen"],
  "/mehr": ["/mehr", "/kalender", "/events", "/mitglieder", "/profil", "/verwaltung"],
};

const matches = (pathname: string, p: string) => pathname === p || pathname.startsWith(p + "/");

function isActive(pathname: string, href: string, aliases: Record<string, string[]> = {}) {
  if (href === "/") return pathname === "/";
  return (aliases[href] ?? [href]).some((p) => matches(pathname, p));
}

export function SidebarLink({ href, label, icon }: { href: string; label: string; icon: IconName }) {
  const slug = useClubSlug();
  const fullPath = usePathname();
  const pathname = slug ? withoutClub(slug, fullPath) : fullPath;
  const active = isActive(pathname, href, { "/kegelabende": TAB_ALIASES["/kegelabende"] });
  const Icon = ICONS[icon];
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-12 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors",
        active ? "bg-messing/15 font-semibold text-messing-hell" : "text-kreide-dim hover:bg-theke-2 hover:text-kreide",
      )}
    >
      <Icon size={20} aria-hidden />
      {label}
    </Link>
  );
}

export function TabLink({ href, label, icon }: { href: string; label: string; icon: IconName }) {
  const slug = useClubSlug();
  const fullPath = usePathname();
  const pathname = slug ? withoutClub(slug, fullPath) : fullPath;
  const active = isActive(pathname, href, TAB_ALIASES);
  const Icon = ICONS[icon];
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium",
        active ? "text-messing-hell" : "text-kreide-dim",
      )}
    >
      <Icon size={24} strokeWidth={active ? 2.4 : 1.8} aria-hidden />
      {label}
    </Link>
  );
}
