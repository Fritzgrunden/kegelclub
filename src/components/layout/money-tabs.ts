import { hasPermission, type Permission } from "@/lib/permissions";
import type { TabItem } from "@/components/ui/tabs";

/**
 * Hauptreiter des Geld-Bereichs („Kasse“ in der Tab-Leiste): Strafen und Kassenbuch.
 * Monatsbeiträge sind eine Strafe „Monatsbeitrag“ aus dem Strafkatalog.
 */
export function moneyTabs(user: { permissions: readonly Permission[] }, active: "strafen" | "kasse"): TabItem[] {
  return [
    { href: "/strafen", label: "Strafen", active: active === "strafen" },
    ...(hasPermission(user, "cash:view") ? [{ href: "/strafen?ansicht=kasse", label: "Kasse", active: active === "kasse" }] : []),
  ];
}
