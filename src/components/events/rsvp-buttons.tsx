"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Check, Clock, MessageSquare, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { inputClass } from "@/components/ui/fields";
import type { RsvpStatus } from "@/server/db/schema";
import { rsvpAction } from "@/server/actions/events";

const MAX_NOTE = 200;

/**
 * Große Zusagen/Absagen-Schalter mit sofortiger (optimistischer) Rückmeldung.
 * Standard ist „zugesagt“; darunter ein optionaler Hinweis (z. B. „komme später“).
 */
export function RsvpButtons({
  eventId,
  status,
  myNote,
  size = "lg",
  disabled,
  note,
}: {
  eventId: string;
  status: RsvpStatus | null;
  /** Eigener gespeicherter Hinweis zur Rückmeldung */
  myNote?: string | null;
  size?: "md" | "lg";
  disabled?: boolean;
  /** Hinweis zur Frist, z. B. „Zu-/Absagen bis Do, 19.11., 19:00 Uhr“ */
  note?: string | null;
}) {
  const [optimistic, setOptimistic] = useOptimistic(status);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(myNote ?? "");
  const [draft, setDraft] = useState(myNote ?? "");
  const [editing, setEditing] = useState(false);

  const save = (next: RsvpStatus, text: string) => {
    setError(null);
    startTransition(async () => {
      setOptimistic(next);
      const fd = new FormData();
      fd.set("eventId", eventId);
      fd.set("status", next);
      fd.set("note", text);
      const res = await rsvpAction(fd);
      if (!res.ok) setError(res.message ?? "Speichern fehlgeschlagen.");
      else {
        setSaved(text.trim());
        setEditing(false);
      }
    });
  };

  const base = cn(
    "flex flex-1 items-center justify-center gap-2 rounded-xl border-2 font-semibold transition-colors",
    size === "lg" ? "min-h-14 text-base" : "min-h-12 text-[15px]",
    "disabled:opacity-50",
  );

  return (
    <div>
      <div className="flex gap-3" role="group" aria-label="Teilnahme">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={optimistic === "ZUGESAGT"}
          onClick={() => save("ZUGESAGT", saved)}
          className={cn(base, optimistic === "ZUGESAGT" ? "border-zusage bg-zusage text-bahn" : "border-zusage/50 text-zusage hover:bg-zusage/10")}
        >
          <Check size={20} aria-hidden /> {optimistic === "ZUGESAGT" ? "Bin dabei" : "Zusagen"}
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={optimistic === "ABGESAGT"}
          onClick={() => save("ABGESAGT", saved)}
          className={cn(base, optimistic === "ABGESAGT" ? "border-absage bg-absage text-white" : "border-absage/50 text-absage hover:bg-absage/10")}
        >
          <X size={20} aria-hidden /> {optimistic === "ABGESAGT" ? "Abgesagt" : "Absagen"}
        </button>
      </div>

      {optimistic && !disabled && (editing ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save(optimistic, draft);
          }}
        >
          <label htmlFor={`rsvp-note-${eventId}`} className="sr-only">Hinweis zur Rückmeldung</label>
          <input
            id={`rsvp-note-${eventId}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={MAX_NOTE}
            autoFocus
            placeholder={optimistic === "ABGESAGT" ? "z. B. bin im Urlaub" : "z. B. komme 30 Min. später"}
            className={cn(inputClass, "min-h-11 w-auto min-w-0 flex-1")}
          />
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 shrink-0 rounded-xl border-2 border-messing px-3 text-sm font-semibold text-messing-hell hover:bg-messing/10 disabled:opacity-50"
          >
            Speichern
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraft(saved);
            setEditing(true);
          }}
          className="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 text-sm text-kreide-dim hover:text-kreide"
        >
          <MessageSquare size={14} aria-hidden className="shrink-0" />
          {saved ? <span className="truncate">„{saved}“ <span className="underline underline-offset-2">ändern</span></span> : "Hinweis hinzufügen"}
        </button>
      ))}
      {optimistic && disabled && saved && (
        <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-kreide-dim">
          <MessageSquare size={14} aria-hidden className="shrink-0" /> <span className="truncate">„{saved}“</span>
        </p>
      )}

      {note && (
        <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-sm text-kreide-dim">
          <Clock size={14} aria-hidden className="shrink-0" /> {note}
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-absage">{error}</p>}
    </div>
  );
}
