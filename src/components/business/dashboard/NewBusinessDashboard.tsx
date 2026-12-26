import { AddPublicationButton } from "@/components/business/dashboard/AddPublicationButton";

/** Пока нет ни одной карточки, у бизнеса одно дело: добавить первую. */
export function NewBusinessDashboard() {
  return (
    <section aria-label="Первая карточка" className="space-y-2.5">
      <h2 className="text-[21px] font-semibold text-[#141210]">Добавьте первую карточку</h2>
      <p className="pb-2 text-[15px] text-[#5C544B]">Бесплатно. Появится после проверки.</p>
      <AddPublicationButton />
    </section>
  );
}
