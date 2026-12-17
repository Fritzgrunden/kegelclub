import type { Permission } from "./permissions";

/**
 * Akzentfarben zur Auswahl. Alle sind hell genug für dunkle Schrift auf Knöpfen
 * und gut lesbar als Schrift auf dem dunklen Holz-Hintergrund.
 */
export const ACCENT_COLORS = {
  messing: { label: "Messing", base: "#d8a23f", light: "#ecc06a", dark: "#8f6a24" },
  kupfer: { label: "Kupfer", base: "#e3884c", light: "#f2ac7d", dark: "#9c5424" },
  rose: { label: "Rosé", base: "#e48fae", light: "#f1b4ca", dark: "#9c4d6b" },
  flieder: { label: "Flieder", base: "#b08be0", light: "#cbaff0", dark: "#6c4c9e" },
  himmel: { label: "Himmelblau", base: "#6aa6e0", light: "#96c3ef", dark: "#3a6a9b" },
  tuerkis: { label: "Türkis", base: "#4db6ad", light: "#7fd2ca", dark: "#2b7770" },
  apfel: { label: "Apfelgrün", base: "#a2c45a", light: "#c1db8b", dark: "#617c2a" },
  silber: { label: "Silber", base: "#b7bec6", light: "#d8dde2", dark: "#6c747d" },
} as const;

export type AccentColor = keyof typeof ACCENT_COLORS;

export function isAccentColor(v: unknown): v is AccentColor {
  return typeof v === "string" && Object.hasOwn(ACCENT_COLORS, v);
}

export function accent(v: string) {
  return ACCENT_COLORS[isAccentColor(v) ? v : "messing"];
}

/** CSS-Variablen, die die Messing-Töne der App für einen Club ersetzen. */
export function accentStyle(v: string): Record<string, string> {
  const c = accent(v);
  return { "--color-messing": c.base, "--color-messing-hell": c.light, "--color-messing-dunkel": c.dark };
}

export interface ClubFeatures {
  cashEnabled: boolean;
  statsEnabled: boolean;
  eventsEnabled: boolean;
}

/** Rechte, die bei ausgeschalteter Funktion für niemanden im Club gelten. */
export function featurePermissions(f: ClubFeatures): Permission[] {
  return [...(f.cashEnabled ? [] : (["cash:view", "cash:manage"] as const)), ...(f.statsEnabled ? [] : (["stats:view"] as const))];
}

export function withFeatures<T extends { permissions: readonly Permission[] }>(user: T, f: ClubFeatures): T {
  const off = featurePermissions(f);
  return off.length ? { ...user, permissions: user.permissions.filter((p) => !off.includes(p)) } : user;
}
