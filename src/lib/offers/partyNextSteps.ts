import { BUSINESS_BOOKINGS_HREF } from "@/lib/business/navigation";

/** Business calendar: requests, manual bookings and blocked time live here. */
export const PARTY_BOOKINGS_CALENDAR_HREF = `${BUSINESS_BOOKINGS_HREF}?view=calendar`;
export const PARTY_BOOKINGS_ACTION_LABEL = "Открыть «Записи и заказы»";

export type PartyNextStep = { title: string; text: string };

/**
 * «Что дальше» for party offers: the same three steps on the review step and
 * after submit. Never promises immediate publication unless it already happened.
 */
export function getPartyNextSteps(stage: "review" | "submitted" | "published"): PartyNextStep[] {
  const moderation: PartyNextStep = stage === "published"
    ? { title: "Предложение опубликовано", text: "Родители уже видят его в конструкторе праздника." }
    : {
        title: "Модерация",
        text: stage === "review"
          ? "После отправки мы проверим предложение. До проверки родители его не видят, результат придёт в уведомления."
          : "Мы проверим предложение. До проверки родители его не видят, результат придёт в уведомления.",
      };
  return [
    moderation,
    {
      title: "Заявки",
      text: "Заявки родителей приходят в раздел «Записи и заказы» и в уведомления. Отвечайте на них там.",
    },
    {
      title: "Даты и записи",
      text: "В календаре раздела можно закрыть занятое время и внести запись по телефону через «+ Новая запись».",
    },
  ];
}
