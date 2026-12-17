import type { Metadata } from "next";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, SubmitButton } from "@/components/ui/fields";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { operatorSetupAction } from "@/server/actions/operator";
import { getOperatorBySetupToken } from "@/server/services/operator";

export const metadata: Metadata = { title: "Zugang einrichten" };

export default async function OperatorSetupPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token ?? "";
  const op = await getOperatorBySetupToken(token);
  return (
    <Card>
      <h1 className="text-2xl font-bold">Zugang einrichten</h1>
      {op ? (
        <>
          <p className="mb-5 mt-1 text-sm text-kreide-dim">
            Lege das Passwort für den Anmeldenamen <strong className="text-kreide">{op.username}</strong> fest.
          </p>
          <ActionForm action={operatorSetupAction} className="flex flex-col gap-4">
            <input type="hidden" name="token" value={token} />
            <Field label="Passwort" name="password" hint="Mindestens 10 Zeichen.">
              <Input name="password" type="password" autoComplete="new-password" required />
            </Field>
            <Field label="Passwort wiederholen" name="passwordConfirm">
              <Input name="passwordConfirm" type="password" autoComplete="new-password" required />
            </Field>
            <SubmitButton className="mt-2 w-full">Passwort speichern</SubmitButton>
          </ActionForm>
        </>
      ) : (
        <Alert tone="error" className="mt-4">Dieser Link ist ungültig oder abgelaufen.</Alert>
      )}
    </Card>
  );
}
