import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getOperatorBySessionToken, type OperatorActor } from "@/server/services/operator";

/** Eigenes Cookie, nur für /betreiber gültig – unabhängig von jedem Club-Konto. */
export const OPERATOR_COOKIE = "kc_operator";

export async function setOperatorCookie(token: string, expiresAt: Date) {
  (await cookies()).set(OPERATOR_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/betreiber",
    expires: expiresAt,
  });
}

export async function getOperatorToken() {
  return (await cookies()).get(OPERATOR_COOKIE)?.value ?? null;
}

export async function clearOperatorCookie() {
  (await cookies()).delete({ name: OPERATOR_COOKIE, path: "/betreiber" });
}

export const getCurrentOperator = cache(async (): Promise<(OperatorActor & { username: string }) | null> => {
  const token = await getOperatorToken();
  if (!token) return null;
  const op = await getOperatorBySessionToken(token);
  return op ? { operatorId: op.id, username: op.username } : null;
});

export async function requireOperator() {
  const op = await getCurrentOperator();
  if (!op) redirect("/betreiber/login");
  return op;
}
