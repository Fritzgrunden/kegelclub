"use client";

import { useEffect, useState } from "react";
import { Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/action-button";
import { regenerateInviteAction } from "@/server/actions/admin";

/** Einladungslink für neue Mitglieder: teilen, kopieren, neu erzeugen. */
export function InviteLink({ path, clubName }: { path: string; clubName: string }) {
  const [url, setUrl] = useState(path);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setUrl(window.location.origin + path);
    setCopied(false);
    setCanShare(typeof navigator.share === "function");
  }, [path]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Kopieren nicht erlaubt – Link steht markierbar im Feld.
    }
  };

  const share = async () => {
    try {
      await navigator.share({ text: `Komm in die App von ${clubName}! Hier registrieren:\n${url}` });
    } catch {
      // Abgebrochen – nichts zu tun.
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-kreide-dim">
        Schick diesen Link an neue Mitglieder, z. B. per WhatsApp. Wer sich darüber registriert, erscheint hier zum Freischalten.
      </p>
      <input
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        aria-label="Einladungslink"
        className="min-h-12 w-full rounded-xl border border-eiche bg-bahn px-3 text-sm text-kreide"
      />
      <div className={canShare ? "grid grid-cols-2 gap-2" : "grid gap-2"}>
        {canShare && (
          <Button variant="primary" onClick={share}>
            <Share2 size={18} aria-hidden /> Teilen
          </Button>
        )}
        <Button variant={canShare ? "secondary" : "primary"} onClick={copy}>
          <Copy size={18} aria-hidden /> {copied ? "Kopiert ✓" : "Kopieren"}
        </Button>
      </div>
      <ActionButton
        action={regenerateInviteAction}
        variant="ghost"
        size="sm"
        confirm={{
          title: "Neuen Einladungslink erzeugen?",
          text: "Der bisherige Link funktioniert danach nicht mehr – z. B. wenn er in falsche Hände geraten ist.",
          confirmLabel: "Neuen Link erzeugen",
        }}
      >
        Neuen Link erzeugen
      </ActionButton>
    </div>
  );
}
