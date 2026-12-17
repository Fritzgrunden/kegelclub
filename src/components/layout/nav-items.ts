import type { Permission } from "@/lib/permissions";

export type IconName =
  | "House" | "CircleDot" | "CalendarDays" | "Ellipsis" | "PartyPopper" | "Users"
  | "Trophy" | "Gavel" | "Wallet" | "CircleUser" | "Settings";

export interface NavItem {
  href: string;
  label: string;
  /** Kürzere Bezeichnung für die mobile Tab-Leiste */
  tabLabel?: string;
  icon: IconName;
  /** Sichtbar, wenn der Benutzer mindestens eines dieser Rechte hat. */
  permission?: Permission | Permission[];
  /** In der mobilen Tab-Leiste anzeigen */
  mobileTab?: boolean;
  /** Nur sichtbar, wenn der Club die Funktion eingeschaltet hat. */
  feature?: "eventsEnabled";
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Start", icon: "House", mobileTab: true },
  { href: "/kegelabende", label: "Kegelabende", tabLabel: "Kegeln", icon: "CircleDot", mobileTab: true },
  { href: "/events", label: "Events", icon: "PartyPopper", feature: "eventsEnabled" },
  { href: "/kalender", label: "Kalender", icon: "CalendarDays" },
  // In der Tab-Leiste „Kasse“: dahinter liegen Strafen (inkl. Monatsbeiträge) und Kassenbuch (Reiter oben auf der Seite)
  { href: "/strafen", label: "Strafen & Kasse", tabLabel: "Kasse", icon: "Wallet", mobileTab: true },
  { href: "/statistik", label: "Statistik", icon: "Trophy", mobileTab: true, permission: "stats:view" },
  { href: "/mitglieder", label: "Mitglieder", icon: "Users" },
  { href: "/profil", label: "Profil", icon: "CircleUser" },
  { href: "/verwaltung", label: "Verwaltung", icon: "Settings", permission: "members:manage" },
];

/** Menü für eine Person: nach Rechten und eingeschalteten Funktionen gefiltert. */
export function navItemsFor(user: { permissions: readonly Permission[] }, features: { eventsEnabled: boolean }): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.feature || features[i.feature])
    .filter((i) => !i.permission || [i.permission].flat().some((p) => user.permissions.includes(p)))
    .map((i) =>
      // Ohne Kasse heißt der Geld-Bereich einfach „Strafen“.
      i.href === "/strafen" && !user.permissions.includes("cash:view") ? { ...i, label: "Strafen", tabLabel: "Strafen", icon: "Gavel" } : i,
    );
}
