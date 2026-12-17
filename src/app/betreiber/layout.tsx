import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PinDiamond } from "@/components/ui/pin-diamond";

export const metadata: Metadata = { title: { default: "Betreiber", template: "%s · Betreiber" }, robots: { index: false } };
export const dynamic = "force-dynamic";

export default function OperatorLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 pb-16 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="mb-6 flex items-center gap-3">
        <PinDiamond className="size-10" />
        <div>
          <p className="font-display text-xl font-bold leading-tight">Kegelclub-App</p>
          <p className="text-sm text-kreide-dim">Betreiber-Bereich</p>
        </div>
      </div>
      {children}
    </main>
  );
}
