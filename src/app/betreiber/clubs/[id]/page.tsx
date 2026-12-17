import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChevronLeft, ExternalLink } from "lucide-react";
import { requireOperator } from "@/server/auth/operator-session";
import { listClubAdmins, listClubsOverview } from "@/server/services/operator";
import { setClubStatusAction } from "@/server/actions/operator";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/action-button";
import { EmergencyLink } from "@/components/operator/emergency-link";
import { DeleteClubForm } from "@/components/operator/delete-club-form";
import { formatDate } from "../../format";

export const metadata: Metadata = { title: "Club" };

export default async function OperatorClubPage({ params }: { params: Promise<{ id: string }> }) {
  const op = await requireOperator();
  const { id } = await params;
  const club = (await listClubsOverview(op)).find((c) => c.id === id);
  if (!club) notFound();
  const admins = await listClubAdmins(op, id);
  const locked = club.status === "GESPERRT";

  return (
    <div className="flex flex-col gap-5">
      <Link href="/betreiber" className="flex min-h-11 items-center gap-1 text-kreide-dim hover:text-kreide">
        <ChevronLeft size={20} aria-hidden /> Alle Clubs
      </Link>

      <Card>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
          {club.name} {locked && <Badge tone="absage">Gesperrt</Badge>}
        </h1>
        <a href={`/${club.slug}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm text-messing-hell hover:underline">
          /{club.slug} <ExternalLink size={14} aria-hidden />
        </a>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-kreide-dim">Mitglieder</dt><dd className="text-lg font-semibold">{club.members}</dd></div>
          <div><dt className="text-kreide-dim">Warten auf Freischaltung</dt><dd className="text-lg font-semibold">{club.pending}</dd></div>
          <div><dt className="text-kreide-dim">Gegründet</dt><dd>{formatDate(club.createdAt)}</dd></div>
          <div><dt className="text-kreide-dim">Zuletzt aktiv</dt><dd>{club.lastActivity ? formatDate(club.lastActivity) : "–"}</dd></div>
        </dl>
      </Card>

      <Card>
        <CardTitle>Notfall: Admin-Passwort</CardTitle>
        <p className="mb-2 text-sm text-kreide-dim">
          Hat ein Admin das Passwort vergessen und gibt es niemanden im Club, der helfen kann? Erzeuge einen Link und schick ihn der Person.
        </p>
        {admins.length === 0 ? (
          <p className="text-kreide-dim">Keine aktive Admin-Person.</p>
        ) : (
          admins.map((a) => <EmergencyLink key={a.id} clubId={club.id} userId={a.id} name={a.name} />)
        )}
      </Card>

      <Card>
        <CardTitle>{locked ? "Club entsperren" : "Club sperren"}</CardTitle>
        <p className="mb-3 text-sm text-kreide-dim">
          {locked
            ? "Danach können sich die Mitglieder wieder anmelden."
            : "Gesperrt kann sich niemand mehr anmelden; wer angemeldet ist, fliegt raus. Die Daten bleiben erhalten."}
        </p>
        <ActionButton
          action={setClubStatusAction}
          fields={{ id: club.id, status: locked ? "AKTIV" : "GESPERRT" }}
          variant={locked ? "primary" : "secondary"}
          className="w-full"
          confirm={locked ? undefined : { title: `${club.name} sperren?`, confirmLabel: "Sperren" }}
        >
          {locked ? "Entsperren" : "Sperren"}
        </ActionButton>
      </Card>

      <Card className="border-absage/50">
        <CardTitle>Club löschen</CardTitle>
        <DeleteClubForm clubId={club.id} slug={club.slug} />
      </Card>
    </div>
  );
}
