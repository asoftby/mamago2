import { redirect } from "next/navigation";

/** Покупка продвижения живёт в одном месте — там же проверяются вход и права. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/business/boost?publicationType=EVENT&publicationId=${encodeURIComponent(id)}`);
}
