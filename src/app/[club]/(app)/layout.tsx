import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { requireClub, requireUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const [user, club] = await Promise.all([requireUser(), requireClub()]);
  return (
    <AppShell user={user} club={club}>
      {children}
    </AppShell>
  );
}
