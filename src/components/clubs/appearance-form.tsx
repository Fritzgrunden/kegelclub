"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { ACCENT_COLORS, type AccentColor } from "@/lib/club-theme";
import type { Club } from "@/server/db/schema";
import { updateAppearanceAction } from "@/server/actions/admin";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/fields";
import { cn } from "@/components/ui/cn";

const FEATURES = [
  { name: "cashEnabled", label: "Kasse", text: "Kassenstand, Einnahmen und Ausgaben" },
  { name: "statsEnabled", label: "Statistik", text: "Anwesenheit und Strafen-Rangliste" },
  { name: "eventsEnabled", label: "Events", text: "Kegeltour, Feiern & Ausflüge" },
] as const;

export function AppearanceForm({ club }: { club: Pick<Club, "accentColor" | "cashEnabled" | "statsEnabled" | "eventsEnabled"> }) {
  const [color, setColor] = useState(club.accentColor);

  return (
    <ActionForm action={updateAppearanceAction} className="flex flex-col gap-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-kreide-dim">Farbe</legend>
        <div className="grid grid-cols-4 gap-2">
          {(Object.entries(ACCENT_COLORS) as [AccentColor, (typeof ACCENT_COLORS)[AccentColor]][]).map(([key, c]) => (
            <label key={key} className="flex cursor-pointer flex-col items-center gap-1 text-xs">
              <input type="radio" name="accentColor" value={key} checked={color === key} onChange={() => setColor(key)} className="peer sr-only" />
              <span
                className={cn(
                  "flex size-11 items-center justify-center rounded-full ring-offset-2 ring-offset-theke peer-focus-visible:ring-2 peer-focus-visible:ring-kreide",
                  color === key && "ring-2 ring-kreide",
                )}
                style={{ backgroundColor: c.base }}
              >
                {color === key && <Check size={20} className="text-bahn" aria-hidden />}
              </span>
              <span className={color === key ? "text-kreide" : "text-kreide-dim"}>{c.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col">
        <legend className="mb-1 text-sm font-medium text-kreide-dim">Funktionen</legend>
        {FEATURES.map((f) => (
          <label key={f.name} className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-eiche/50 py-2 last:border-0">
            <input type="checkbox" name={f.name} defaultChecked={club[f.name]} className="size-5 accent-[var(--color-messing)]" />
            <span className="flex-1">
              <span className="block font-semibold">{f.label}</span>
              <span className="block text-sm text-kreide-dim">{f.text}</span>
            </span>
          </label>
        ))}
        <p className="mt-2 text-xs text-kreide-dim">Ausgeschaltete Bereiche verschwinden für alle aus Menü und Startseite. Die Daten bleiben erhalten.</p>
      </fieldset>

      <SubmitButton>Speichern</SubmitButton>
    </ActionForm>
  );
}
