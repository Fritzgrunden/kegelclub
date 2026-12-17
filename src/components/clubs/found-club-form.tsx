"use client";

import { useEffect, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, SubmitButton } from "@/components/ui/fields";
import { foundClubAction } from "@/server/actions/auth";

/** Vorschlag für den Link aus dem Vereinsnamen: „KC Gut Holz Köln“ → „kc-gut-holz-koeln“. */
export function suggestSlug(name: string) {
  return name
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export function FoundClubForm({ code }: { code: string }) {
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.host), []);

  return (
    <ActionForm action={foundClubAction} className="flex flex-col gap-4">
      <input type="hidden" name="code" value={code} />
      <h2 className="font-display text-lg font-bold">Der Club</h2>
      <Field label="Vereinsname" name="clubName">
        <Input
          name="clubName"
          required
          maxLength={80}
          onChange={(e) => {
            if (!slugEdited) setSlug(suggestSlug(e.target.value));
          }}
        />
      </Field>
      <Field label="Link zu eurem Club" name="clubSlug" hint={`${origin || "…"}/${slug || "euer-club"} · nur a–z, 0–9 und Bindestrich`}>
        <Input
          name="clubSlug"
          required
          value={slug}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => {
            setSlugEdited(true);
            setSlug(e.target.value.toLowerCase());
          }}
        />
      </Field>

      <h2 className="mt-2 font-display text-lg font-bold">Deine Daten</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Vorname" name="firstName">
          <Input name="firstName" autoComplete="given-name" required />
        </Field>
        <Field label="Nachname" name="lastName">
          <Input name="lastName" autoComplete="family-name" required />
        </Field>
      </div>
      <Field label="Spitzname (optional)" name="nickname">
        <Input name="nickname" />
      </Field>
      <Field label="E-Mail" name="email">
        <Input name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <Field label="Passwort" name="password" hint="Mindestens 10 Zeichen.">
        <Input name="password" type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Passwort wiederholen" name="passwordConfirm">
        <Input name="passwordConfirm" type="password" autoComplete="new-password" required />
      </Field>
      <SubmitButton pendingText="Club wird angelegt …" className="mt-2 w-full">Club gründen</SubmitButton>
    </ActionForm>
  );
}
