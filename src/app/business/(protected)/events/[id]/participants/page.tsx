import { redirect } from "next/navigation";

/** Участники открываются окном из списка событий; старые ссылки ведут к нему. */
export default function EventParticipantsPage() {
  redirect("/business/events");
}
