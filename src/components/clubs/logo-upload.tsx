"use client";

import { useActionState, useEffect, useRef, useState, startTransition } from "react";
import { ImageUp } from "lucide-react";
import type { ActionResult } from "@/lib/action-result";
import type { Club } from "@/server/db/schema";
import { removeLogoAction, uploadLogoAction } from "@/server/actions/admin";
import { Alert } from "@/components/ui/alert";
import { ActionButton } from "@/components/ui/action-button";
import { buttonClass } from "@/components/ui/button";
import { Spinner } from "@/components/ui/fields";
import { ClubLogo } from "./club-logo";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const BACKGROUND = "#1d1510";

/**
 * Zeichnet das Logo quadratisch in `size` Pixel. `padding` lässt Rand frei (für Handy-Symbole,
 * die Android rund oder eckig zuschneidet); dann wird der Hintergrund gefüllt.
 */
async function square(bitmap: ImageBitmap, size: number, padding = 0): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  if (padding > 0) {
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, size, size);
  }
  const inner = size * (1 - 2 * padding);
  const scale = inner / Math.max(bitmap.width, bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("logo"))), "image/png"));
  return new File([blob], `logo-${size}.png`, { type: "image/png" });
}

export function LogoUpload({ club }: { club: Pick<Club, "logo" | "name"> }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(uploadLogoAction, null);
  const [preview, setPreview] = useState<string | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => { if (state?.ok) setPreview(null); }, [state]);

  const onFile = async (file: File | undefined) => {
    setClientError(null);
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) return setClientError("Bitte ein JPG-, PNG- oder WebP-Bild wählen.");
    if (file.size > 15 * 1024 * 1024) return setClientError("Das Bild ist zu groß.");
    try {
      const bitmap = await createImageBitmap(file);
      const [large, small, maskable] = await Promise.all([square(bitmap, 512), square(bitmap, 192), square(bitmap, 512, 0.14)]);
      setPreview(URL.createObjectURL(large));
      const fd = new FormData();
      fd.set("large", large);
      fd.set("small", small);
      fd.set("maskable", maskable);
      startTransition(() => action(fd));
    } catch {
      setClientError("Das Bild konnte nicht gelesen werden. Bitte ein anderes probieren.");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative flex size-20 shrink-0 items-center justify-center rounded-xl border border-eiche bg-bahn p-2">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Vorschau" className="size-full object-contain" />
        ) : (
          <ClubLogo club={club} className="size-full" />
        )}
        {pending && <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/50"><Spinner /></span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <input ref={input} type="file" accept={ACCEPTED.join(",")} className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Logo auswählen" />
        <button type="button" disabled={pending} onClick={() => input.current?.click()} className={buttonClass("secondary", "sm")}>
          <ImageUp size={18} aria-hidden /> {club.logo ? "Logo ersetzen" : "Logo hochladen"}
        </button>
        {club.logo && !preview && (
          <ActionButton action={removeLogoAction} variant="ghost" size="sm" confirm={{ title: "Logo entfernen?", text: "Dann erscheint wieder das Kegel-Motiv.", confirmLabel: "Entfernen" }}>
            Entfernen
          </ActionButton>
        )}
        <p className="text-xs text-kreide-dim">Am besten quadratisch, z. B. euer Wappen. Erscheint auch als Symbol der Handy-App.</p>
      </div>
      {(clientError || (state && !state.ok)) && <Alert tone="error" className="w-full">{clientError ?? state?.message}</Alert>}
    </div>
  );
}
