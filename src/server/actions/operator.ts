"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import type { ClubStatus } from "@/server/db/schema";
import {
  authenticateOperator,
  completeOperatorSetup,
  createAdminEmergencyLink,
  createFoundingLink,
  deleteClub,
  deleteOperatorSession,
  revokeFoundingCode,
  setClubStatus,
} from "@/server/services/operator";
import { clearOperatorCookie, getOperatorToken, requireOperator, setOperatorCookie } from "@/server/auth/operator-session";
import { getClientKey, getRequestOrigin } from "@/server/auth/session";
import { AppError } from "@/lib/errors";
import { optStr, runAction, str } from "./utils";

export async function operatorLoginAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let ok = false;
  const result = await runAction(async () => {
    const { token, expiresAt } = await authenticateOperator(str(fd, "username"), str(fd, "password"), await getClientKey());
    await setOperatorCookie(token, expiresAt);
    ok = true;
  });
  if (ok) redirect("/betreiber");
  return result;
}

export async function operatorSetupAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let ok = false;
  const result = await runAction(async () => {
    if (str(fd, "password") !== str(fd, "passwordConfirm")) {
      throw new AppError("Die Passwörter stimmen nicht überein.", "VALIDATION", { passwordConfirm: "Stimmt nicht mit dem Passwort überein." });
    }
    const { token, expiresAt } = await completeOperatorSetup(str(fd, "token"), str(fd, "password"));
    await setOperatorCookie(token, expiresAt);
    ok = true;
  });
  if (ok) redirect("/betreiber");
  return result;
}

export async function operatorLogoutAction() {
  const token = await getOperatorToken();
  if (token) await deleteOperatorSession(token);
  await clearOperatorCookie();
  redirect("/betreiber/login");
}

export async function createFoundingLinkAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult & { url?: string }> {
  let url: string | undefined;
  const result = await runAction(async () => {
    const code = await createFoundingLink(await requireOperator(), optStr(fd, "note"));
    url = `${(await getRequestOrigin()) ?? ""}/gruenden?code=${code}`;
    revalidatePath("/betreiber");
  });
  return { ...result, url };
}

export async function revokeFoundingCodeAction(fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await revokeFoundingCode(await requireOperator(), str(fd, "code"));
    revalidatePath("/betreiber");
  });
}

export async function setClubStatusAction(fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const status = str(fd, "status") as ClubStatus;
    if (status !== "AKTIV" && status !== "GESPERRT") throw new AppError("Ungültiger Status.");
    await setClubStatus(await requireOperator(), str(fd, "id"), status);
    revalidatePath("/betreiber", "layout");
  });
}

export async function deleteClubAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let ok = false;
  const result = await runAction(async () => {
    await deleteClub(await requireOperator(), str(fd, "id"), str(fd, "confirm"));
    ok = true;
  });
  if (ok) redirect("/betreiber?geloescht=1");
  return result;
}

export async function createEmergencyLinkAction(fd: FormData): Promise<ActionResult & { url?: string }> {
  let url: string | undefined;
  const result = await runAction(async () => {
    url = await createAdminEmergencyLink(await requireOperator(), str(fd, "clubId"), str(fd, "userId"), await getRequestOrigin());
  });
  return { ...result, url };
}
