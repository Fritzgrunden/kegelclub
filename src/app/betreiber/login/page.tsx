import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, SubmitButton } from "@/components/ui/fields";
import { Card } from "@/components/ui/card";
import { operatorLoginAction } from "@/server/actions/operator";
import { getCurrentOperator } from "@/server/auth/operator-session";

export const metadata: Metadata = { title: "Anmelden" };

export default async function OperatorLoginPage() {
  if (await getCurrentOperator()) redirect("/betreiber");
  return (
    <Card>
      <h1 className="mb-5 text-2xl font-bold">Anmelden</h1>
      <ActionForm action={operatorLoginAction} className="flex flex-col gap-4">
        <Field label="E-Mail" name="username">
          <Input name="username" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" required />
        </Field>
        <Field label="Passwort" name="password">
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        <SubmitButton pendingText="Anmelden …" className="mt-2 w-full">Anmelden</SubmitButton>
      </ActionForm>
    </Card>
  );
}
