import type { CHANNELS } from "./model";

/** Повод и текст письма. Отправляет человек: здесь только готовый черновик. */
export type OfferReason = "ARTICLE" | "EVENTS" | "CATALOG" | "PRO";
export const OFFER_REASON_LABELS: Record<OfferReason, string> = {
  ARTICLE: "О нём написали", EVENTS: "События в афише", CATALOG: "Место в каталоге", PRO: "Управляет сам, можно предложить PRO",
};

export type OfferFacts = {
  name: string;
  registered: boolean;
  article: { title: string; url: string } | null;
  /** Public page of the place; null while the place is a draft or does not exist. */
  page: { url: string; claimUrl: string } | null;
  events: number;
  /** Places of the same category and city whose owners already run their pages. */
  similar: number;
};

/** Сравнение с соседями показываем, только когда оно что-то значит. Конкурентов не называем. */
export const SIMILAR_MIN = 5;
export const REMIND_DAYS = 3;
export const LETTER_MAX = 4000;

/** Inner quotes of «Парк «Лесная поляна»» become „…“, as Russian typography asks. */
const quoted = (name: string) => `«${name.replace(/«/g, "„").replace(/»/g, "“")}»`;

export function offerReason(facts: Pick<OfferFacts, "registered" | "article" | "events">): OfferReason {
  return facts.registered ? "PRO" : facts.article ? "ARTICLE" : facts.events > 0 ? "EVENTS" : "CATALOG";
}

export function offerLetter({ name, registered, article, page, events, similar }: OfferFacts): string {
  const wrote = article ? `рассказали о вас в материале ${quoted(article.title)}: ${article.url}` : "";
  const fix = "Если заметили неточность в статье, напишите, поправим.";
  if (registered) {
    return [
      `Здравствуйте!${article ? ` Мы ${wrote}\nСпасибо, что ведёте страницу сами.` : ""}`,
      "Сейчас у вас бесплатный тариф. На PRO можно публиковать предложения без ограничений и включить онлайн-запись на все события.",
      "Если интересно, пришлю условия и счёт.",
    ].join("\n\n");
  }
  if (article && page) {
    return [
      `Здравствуйте! Мы в mamaGo ${wrote}`,
      `Страница вашего места у нас уже есть: ${page.url}`,
      `Вы можете бесплатно взять её под управление: обновить фото, цены и часы работы, добавить события и видеть статистику. Это по ссылке: ${page.claimUrl}`,
      fix,
    ].join("\n\n");
  }
  if (!page) {
    return [
      article ? `Здравствуйте! Мы в mamaGo ${wrote}` : "Здравствуйте! Это mamaGo, семейная афиша.",
      "Хотим сделать для вас отдельную страницу, чтобы родители видели цены, часы работы и контакты. Это бесплатно. Ответьте на это сообщение, и мы подготовим страницу и передадим её вам под управление.",
      ...(article ? [fix] : []),
    ].join("\n\n");
  }
  if (events > 0) {
    return [
      `Здравствуйте! События в ${quoted(name)} уже есть в афише mamaGo: ${page.url}`,
      `Вы можете бесплатно вести страницу и афишу сами: менять даты и цены, добавлять новые события и видеть статистику. Забрать страницу: ${page.claimUrl}`,
    ].join("\n\n");
  }
  return [
    `Здравствуйте! ${quoted(name)} уже есть в mamaGo, семейной афише: ${page.url}`,
    `${similar >= SIMILAR_MIN ? `Похожих мест в вашем городе, которые сами ведут страницу, публикуют события и видят статистику: ${similar}. ` : ""}У вашей страницы пока нет владельца. Забрать её можно бесплатно: ${page.claimUrl}`,
  ].join("\n\n");
}

/** Куда можно отправить: только каналы, для которых есть контакт. */
export function offerChannels(people: { phone: string | null; email: string | null; handle: string | null }[]): (typeof CHANNELS)[number][] {
  const phone = people.some((person) => person.phone);
  const handle = people.some((person) => person.handle);
  return [
    ...(phone ? ["TELEGRAM", "VIBER"] as const : []),
    ...(handle ? ["INSTAGRAM"] as const : []),
    ...(people.some((person) => person.email) ? ["EMAIL"] as const : []),
    ...(phone ? ["SMS"] as const : []),
    ...(handle && !phone ? ["TELEGRAM"] as const : []),
  ];
}
