"use client";

import { useActionState } from "react";
import { deleteClubAction } from "@/server/actions/operator";
import { Field, Input } from "@/components/ui/fields";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";

export function DeleteClubForm({ clubId, slug }: { clubId: string; slug: string }) {
  const [state, action, pending] = useActionState(deleteClubAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={clubId} />
      <p className="text-sm text-kreide-dim">
        Löscht den Club mit allen Mitgliedern, Terminen, Strafen und Kassendaten. Das lässt sich nicht rückgängig machen.
      </p>
      <Field label={`Zur Bestätigung „${slug}“ eingeben`} name="confirm">
        <Input name="confirm" autoComplete="off" autoCapitalize="none" spellCheck={false} required />
      </Field>
      {state && !state.ok && <Alert tone="error">{state.message}</Alert>}
      <button type="submit" disabled={pending} className={buttonClass("danger", "md")}>
        {pending ? "Lösche …" : "Club endgültig löschen"}
      </button>
    </form>
  );
}
