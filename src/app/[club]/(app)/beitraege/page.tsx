import { redirect } from "next/navigation";
import { clubPath } from "@/server/auth/session";

/** Monatsbeiträge sind jetzt Strafen („Monatsbeitrag“) – alte Lesezeichen landen bei den Strafen. */
export default async function DuesPage() {
  redirect(await clubPath("/strafen"));
}
