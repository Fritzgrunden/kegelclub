import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireClub, requireUser } from "@/server/auth/session";
import { EventListPage } from "@/components/events/event-list-page";

export const metadata: Metadata = { title: "Events" };

export default async function Page({ searchParams }: { searchParams: Promise<{ zeit?: string }> }) {
  const [user, club] = await Promise.all([requireUser(), requireClub()]);
  if (!club.eventsEnabled) notFound();
  const { zeit } = await searchParams;
  return <EventListPage user={user} kind="EVENT" past={zeit === "vergangen"} basePath="/events" />;
}
