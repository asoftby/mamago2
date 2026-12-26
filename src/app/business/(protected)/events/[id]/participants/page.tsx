import { redirect } from "next/navigation";

/** Участники открываются окном поверх списка событий; старые ссылки ведут к окну нужного события и сеанса. */
export default async function EventParticipantsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sessionId?: string | string[]; date?: string | string[] }>;
}) {
  const [{ id }, { sessionId, date }] = await Promise.all([params, searchParams]);
  const query = new URLSearchParams({ participants: id });
  if (typeof sessionId === "string") query.set("sessionId", sessionId);
  if (typeof date === "string") query.set("date", date);
  redirect(`/business/events?${query}`);
}
