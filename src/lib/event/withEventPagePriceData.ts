import type { EventPageData } from "@/lib/event/eventPageTypes";
import { isRichTextMeaningful } from "@/lib/richtext/utils";
import { buildPublicPriceNotesHtml } from "@/lib/richtext/priceNotesHtml";

/**
 * Собирает публичный блок «Сколько это стоит» на границе сервер/view-model:
 * одно поле «Подробнее о стоимости» + ещё не пересохранённые строки priceItems
 * (совместимость без миграции БД). Клиент получает только санитайзенный HTML.
 */
export function withEventPagePriceData<T extends EventPageData>(
  data: T,
  rawPriceItems: unknown,
): T {
  const priceDetails =
    data.priceDetails && isRichTextMeaningful(data.priceDetails)
      ? data.priceDetails
      : undefined;
  const priceNotesHtml = buildPublicPriceNotesHtml(priceDetails, rawPriceItems);

  return {
    ...data,
    priceDetails,
    priceNotesHtml: priceNotesHtml || undefined,
  };
}
