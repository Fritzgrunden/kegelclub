"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createFoundingLinkAction } from "@/server/actions/operator";
import { Field, Input } from "@/components/ui/fields";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { LinkBox } from "./link-box";

export function FoundingLinkForm() {
  const [state, action, pending] = useActionState(createFoundingLinkAction, null);
  const [url, setUrl] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && state.url) {
      setUrl(state.url);
      form.current?.reset();
    }
  }, [state]);

  return (
    <div className="flex flex-col gap-3">
      <form ref={form} action={action} className="flex flex-col gap-3">
        <Field label="Für wen? (nur für dich)" name="note">
          <Input name="note" placeholder="z. B. Hans vom KC Alle Neune" maxLength={100} />
        </Field>
        <button type="submit" disabled={pending} className={buttonClass("primary", "lg")}>{pending ? "Erzeuge …" : "Gründungslink erzeugen"}</button>
      </form>
      {state && !state.ok && <Alert tone="error">{state.message}</Alert>}
      {url && (
        <>
          <Alert tone="success">Link erstellt. Er gilt für genau einen Club.</Alert>
          <LinkBox url={url} shareText="Hier kannst du euren Club in der Kegelclub-App anlegen:" />
        </>
      )}
    </div>
  );
}
