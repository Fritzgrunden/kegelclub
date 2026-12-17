import { redirect } from "next/navigation";

/** Monatsbeiträge sind jetzt Strafen („Monatsbeitrag“) – alte Lesezeichen landen bei den Strafen. */
export default function DuesPage() {
  redirect("/strafen");
}
