import Link from "next/link";
import type { Metadata } from "next";
import { ChevronRight, LogOut } from "lucide-react";
import { requireOperator } from "@/server/auth/operator-session";
import { listClubsOverview, listFoundingCodes } from "@/server/services/operator";
import { operatorLogoutAction, revokeFoundingCodeAction } from "@/server/actions/operator";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { ActionButton } from "@/components/ui/action-button";
import { FoundingLinkForm } from "@/components/operator/founding-link-form";
import { formatDate } from "./format";

export const metadata: Metadata = { title: "Übersicht" };

export default async function OperatorHome({ searchParams }: { searchParams: Promise<{ geloescht?: string }> }) {
  const op = await requireOperator();
  const [clubList, codes, sp] = await Promise.all([listClubsOverview(op), listFoundingCodes(op), searchParams]);
  const openCodes = codes.filter((c) => !c.usedAt && !c.revokedAt);
  const usedCodes = codes.filter((c) => c.usedAt).slice(0, 10);

  return (
    <div className="flex flex-col gap-5">
      {sp.geloescht && <Alert tone="success">Der Club wurde gelöscht.</Alert>}

      <Card>
        <CardTitle>Clubs ({clubList.length})</CardTitle>
        <ul className="flex flex-col">
          {clubList.map((c) => (
            <li key={c.id} className="border-b border-eiche/50 last:border-0">
              <Link href={`/betreiber/clubs/${c.id}`} className="flex min-h-16 items-center gap-3 py-2 hover:bg-theke-2/40">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-semibold">
                    <span className="truncate">{c.name}</span>
                    {c.status === "GESPERRT" && <Badge tone="absage">Gesperrt</Badge>}
                  </p>
                  <p className="truncate text-sm text-kreide-dim">
                    /{c.slug} · {c.members} {c.members === 1 ? "Mitglied" : "Mitglieder"}
                    {c.pending > 0 ? ` · ${c.pending} wartend` : ""}
                  </p>
                  <p className="text-xs text-kreide-dim/80">
                    Gegründet {formatDate(c.createdAt)} · zuletzt aktiv {c.lastActivity ? formatDate(c.lastActivity) : "–"}
                  </p>
                </div>
                <ChevronRight size={20} className="shrink-0 text-kreide-dim" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardTitle>Neuer Club</CardTitle>
        <p className="mb-4 text-sm text-kreide-dim">Ein Gründungslink gilt für genau einen Club. Schick ihn z. B. per WhatsApp.</p>
        <FoundingLinkForm />
        {openCodes.length > 0 && (
          <>
            <h3 className="mb-2 mt-6 text-sm font-semibold text-kreide-dim">Noch nicht benutzt</h3>
            <ul className="flex flex-col">
              {openCodes.map((c) => (
                <li key={c.code} className="flex min-h-14 items-center gap-3 border-b border-eiche/50 py-2 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{c.note || "Ohne Notiz"}</p>
                    <p className="text-xs text-kreide-dim">erstellt {formatDate(c.createdAt)}</p>
                  </div>
                  <ActionButton
                    action={revokeFoundingCodeAction}
                    fields={{ code: c.code }}
                    variant="ghost"
                    size="sm"
                    confirm={{ title: "Gründungslink widerrufen?", text: "Der Link funktioniert danach nicht mehr.", confirmLabel: "Widerrufen" }}
                  >
                    Widerrufen
                  </ActionButton>
                </li>
              ))}
            </ul>
          </>
        )}
        {usedCodes.length > 0 && (
          <>
            <h3 className="mb-2 mt-6 text-sm font-semibold text-kreide-dim">Zuletzt benutzt</h3>
            <ul className="flex flex-col gap-1 text-sm">
              {usedCodes.map((c) => (
                <li key={c.code} className="text-kreide-dim">
                  {c.note || "Ohne Notiz"} → <span className="text-kreide">{c.clubName ?? "gelöschter Club"}</span> ({formatDate(c.usedAt!)})
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <form action={operatorLogoutAction}>
        <button type="submit" className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border border-eiche text-kreide-dim hover:text-kreide">
          <LogOut size={20} aria-hidden /> Abmelden ({op.username})
        </button>
      </form>
    </div>
  );
}
