"use client";

import { useEffect, useState } from "react";
import { Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Erzeugter Link zum Weiterschicken: markierbar, kopieren, am Handy teilen. */
export function LinkBox({ url, shareText }: { url: string; shareText: string }) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);

  return (
    <div className="flex flex-col gap-2">
      <input
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        aria-label="Link"
        className="min-h-12 w-full rounded-xl border border-eiche bg-bahn px-3 text-sm text-kreide"
      />
      <div className={canShare ? "grid grid-cols-2 gap-2" : "grid gap-2"}>
        {canShare && (
          <Button variant="primary" onClick={() => navigator.share({ text: `${shareText}\n${url}` }).catch(() => {})}>
            <Share2 size={18} aria-hidden /> Teilen
          </Button>
        )}
        <Button
          variant={canShare ? "secondary" : "primary"}
          onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => {})}
        >
          <Copy size={18} aria-hidden /> {copied ? "Kopiert ✓" : "Kopieren"}
        </Button>
      </div>
    </div>
  );
}
