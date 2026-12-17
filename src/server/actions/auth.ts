"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ActionResult } from "@/lib/action-result";
import { AppError } from "@/lib/errors";
import { authenticate, deleteSession, registerUser, requestPasswordReset, resetPassword } from "@/server/services/auth";
import { notifyNewRegistration } from "@/server/services/notifications";
import { clearSessionCookie, clubPath, getClientKey, getSessionToken, requireClub, setSessionCookie } from "@/server/auth/session";
import { withClub } from "@/lib/club-routes";
import { foundClub } from "@/server/services/clubs";
import { optStr, runAction, str } from "./utils";

/** Nur Ziele im eigenen Club zulassen ("/strafen" oder "/<club>/strafen"), sonst die Startseite des Clubs. */
function safeRedirectTarget(slug: string, next: string) {
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return withClub(slug, "/");
  if (next === `/${slug}` || next.startsWith(`/${slug}/`) || next.startsWith(`/${slug}?`)) return next;
  return withClub(slug, next);
}

export async function loginAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let ok = false;
  const club = await requireClub();
  const result = await runAction(async () => {
    const { token, expiresAt } = await authenticate(club.id, str(fd, "email"), str(fd, "password"), await getClientKey());
    await setSessionCookie(club.id, token, expiresAt);
    ok = true;
  });
  if (ok) redirect(safeRedirectTarget(club.slug, str(fd, "next")));
  return result;
}

export async function registerAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    if (str(fd, "password") !== str(fd, "passwordConfirm")) {
      throw new AppError("Die Passwörter stimmen nicht überein.", "VALIDATION", { passwordConfirm: "Stimmt nicht mit dem Passwort überein." });
    }
    const club = await requireClub();
    const user = await registerUser(
      club.id,
      str(fd, "einladung"),
      {
        email: str(fd, "email"),
        password: str(fd, "password"),
        firstName: str(fd, "firstName"),
        lastName: str(fd, "lastName"),
        nickname: optStr(fd, "nickname"),
        birthday: optStr(fd, "birthday"),
      },
      await getClientKey(),
    );
    after(() => notifyNewRegistration(user.id));
    return "Registrierung erfolgreich! Sobald ein Admin dein Konto freigeschaltet hat, kannst du dich anmelden.";
  });
}

export async function forgotPasswordAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await requestPasswordReset(await requireClub(), str(fd, "email"), await getClientKey());
    return "Falls ein Konto mit dieser E-Mail existiert, haben wir dir einen Link zum Zurücksetzen geschickt.";
  });
}

export async function resetPasswordAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let ok = false;
  const result = await runAction(async () => {
    if (str(fd, "password") !== str(fd, "passwordConfirm")) {
      throw new AppError("Die Passwörter stimmen nicht überein.", "VALIDATION", { passwordConfirm: "Stimmt nicht mit dem Passwort überein." });
    }
    await resetPassword((await requireClub()).id, str(fd, "token"), str(fd, "password"));
    ok = true;
  });
  if (ok) redirect(await clubPath("/login?zurueckgesetzt=1"));
  return result;
}

export async function logoutAction() {
  const club = await requireClub();
  const token = await getSessionToken(club.id);
  if (token) await deleteSession(token);
  await clearSessionCookie(club.id);
  redirect(await clubPath("/login"));
}

/** Club über einen Gründungslink anlegen; die Gründerin/der Gründer ist danach direkt angemeldet. */
export async function foundClubAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let target: string | null = null;
  const result = await runAction(async () => {
    if (str(fd, "password") !== str(fd, "passwordConfirm")) {
      throw new AppError("Die Passwörter stimmen nicht überein.", "VALIDATION", { passwordConfirm: "Stimmt nicht mit dem Passwort überein." });
    }
    const founded = await foundClub(
      str(fd, "code"),
      {
        clubName: str(fd, "clubName"),
        clubSlug: str(fd, "clubSlug"),
        email: str(fd, "email"),
        password: str(fd, "password"),
        firstName: str(fd, "firstName"),
        lastName: str(fd, "lastName"),
        nickname: optStr(fd, "nickname"),
      },
      await getClientKey(),
    );
    await setSessionCookie(founded.clubId, founded.token, founded.expiresAt);
    target = withClub(founded.slug, "/verwaltung?neu=1");
  });
  if (target) redirect(target);
  return result;
}
