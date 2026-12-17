import type { ReactNode } from "react";
import { ClubLogo } from "@/components/clubs/club-logo";
import { requireClub } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const club = await requireClub();
  const clubName = club.name;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8 flex items-center gap-3">
        <ClubLogo club={club} className="size-12" />
        <div>
          <p className="font-display text-2xl font-bold leading-tight">{clubName}</p>
          <p className="text-sm text-kreide-dim">Vereins-App</p>
        </div>
      </div>
      <div className="rounded-2xl border border-eiche bg-theke p-5 sm:p-6">{children}</div>
    </main>
  );
}
