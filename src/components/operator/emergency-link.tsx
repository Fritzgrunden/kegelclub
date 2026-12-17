"use client";

import { useState, useTransition } from "react";
import { KeyRound } from "lucide-react";
import { createEmergencyLinkAction } from "@/server/actions/operator";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/fields";
import { Alert } from "@/components/ui/alert";
import { LinkBox } from "./link-box";

export function EmergencyLink({ clubId, userId, name }: { clubId: string; userId: string; name: string }) {
  const [pending, start] = useTransition();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const create = () =>
    start(async () => {
      setError(null);
      const fd = new FormData();
      fd.set("clubId", clubId);
      fd.set("userId", userId);
      const res = await createEmergencyLinkAction(fd);
      if (res.ok && res.url) setUrl(res.url);
      else setError(res.message ?? "Link konnte nicht erzeugt werden.");
    });

  return (
    <div className="flex flex-col gap-2 border-b border-eiche/50 py-3 last:border-0">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold">{name}</span>
        {!url && (
          <Button variant="secondary" size="sm" onClick={create} disabled={pending}>
            {pending ? <Spinner /> : <KeyRound size={16} aria-hidden />} Passwort-Link
          </Button>
        )}
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {url && <LinkBox url={url} shareText={`Hallo ${name}, über diesen Link kannst du ein neues Passwort festlegen (24 Stunden gültig):`} />}
    </div>
  );
}
