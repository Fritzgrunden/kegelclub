import Link from "@/components/ui/link";
import type { Metadata } from "next";
import { RegisterForm } from "@/components/members/register-form";
import { Alert } from "@/components/ui/alert";
import { requireClub } from "@/server/auth/session";
import { isValidInviteCode } from "@/server/services/auth";

export const metadata: Metadata = { title: "Registrieren" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ einladung?: string }> }) {
  const club = await requireClub();
  const code = (await searchParams).einladung ?? "";
  const valid = await isValidInviteCode(club.id, code);

  return (
    <>
      <h1 className="text-2xl font-bold">Registrieren</h1>
      {valid ? (
        <>
          <p className="mb-5 mt-1 text-sm text-kreide-dim">Nach der Registrierung schaltet ein Admin dein Konto frei.</p>
          <RegisterForm inviteCode={code} />
        </>
      ) : (
        <Alert tone="error" className="mt-4">
          {code
            ? "Dieser Einladungslink ist nicht mehr gültig. Bitte frag im Club nach dem aktuellen Link."
            : "Registrieren geht nur über den Einladungslink deines Clubs. Bitte frag einen Admin danach."}
        </Alert>
      )}
      <p className="mt-6 text-center text-sm text-kreide-dim">
        Schon registriert? <Link href="/login" className="font-semibold text-messing-hell hover:underline">Anmelden</Link>
      </p>
    </>
  );
}
