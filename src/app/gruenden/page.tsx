import type { Metadata } from "next";
import { PinDiamond } from "@/components/ui/pin-diamond";
import { Alert } from "@/components/ui/alert";
import { FoundClubForm } from "@/components/clubs/found-club-form";
import { isFoundingCodeUsable } from "@/server/services/clubs";

export const metadata: Metadata = { title: "Club gründen", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function FoundClubPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const code = (await searchParams).code ?? "";
  const usable = await isFoundingCodeUsable(code);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8 flex items-center gap-3">
        <PinDiamond className="size-12" />
        <div>
          <p className="font-display text-2xl font-bold leading-tight">Kegelclub-App</p>
          <p className="text-sm text-kreide-dim">Eigenen Club gründen</p>
        </div>
      </div>
      <div className="rounded-2xl border border-eiche bg-theke p-5 sm:p-6">
        <h1 className="text-2xl font-bold">Club gründen</h1>
        {usable ? (
          <>
            <p className="mb-5 mt-1 text-sm text-kreide-dim">
              Du legst den Club an und bist danach seine erste Admin-Person. Deine Mitglieder lädst du anschließend per Link ein.
            </p>
            <FoundClubForm code={code} />
          </>
        ) : (
          <Alert tone="error" className="mt-4">
            {code
              ? "Dieser Gründungslink ist ungültig oder wurde schon benutzt."
              : "Einen Club gründen kannst du im Moment nur mit einem persönlichen Gründungslink."}
          </Alert>
        )}
      </div>
    </main>
  );
}
