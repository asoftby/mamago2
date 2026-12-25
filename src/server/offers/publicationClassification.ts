/**
 * Advisory classification only: never silently convert an existing publication.
 * HIGH confidence OFFER stops publishing as an Event, so it needs the service to be named in the
 * title: descriptions of ordinary events often mention memberships, regular classes or tickets.
 */
export type PublicationClassification = { type: "EVENT" | "OFFER" | "REVIEW"; confidence: "HIGH" | "MEDIUM" | "LOW"; reason: string; productType?: "PLACE_VISIT" | "REGULAR_ACTIVITY" | "PARTY_SERVICE" };

const EVENT_WORDS = /спектакл|концерт|выступлени|представлени|мастер-класс|фестивал|[её]лк[аиу]|шоу|экскурси|выставк|квест|турнир|соревновани|ярмарк|открыт(?:ый|ое|ая) (?:урок|занятие|тренировка)|день открытых дверей|презентаци/;

const SERVICES = [
  { pattern: /абонемент|регулярн(?:ые|ое|ый) занят|курс занятий/, reason: "Регулярная услуга или абонемент", productType: "REGULAR_ACTIVITY" },
  { pattern: /организац(?:ия|ию) (?:детского )?праздник|праздник под ключ/, reason: "Услуга организации праздника", productType: "PARTY_SERVICE" },
  { pattern: /посещени(?:е|я) (?:игрового|батутного|развлекательного) центр|входн(?:ой|ые) билет(?:ы)? в (?:игровой|батутный) центр/, reason: "Посещение площадки", productType: "PLACE_VISIT" },
] as const;

export function classifyPublication(input: { title: string; description?: string | null; hasFixedSession?: boolean; hasExternalTicketUrl?: boolean }): PublicationClassification {
  const title = input.title.toLowerCase();
  const description = (input.description ?? "").toLowerCase();
  // A named event with a dated occurrence can advertise memberships too.
  if (input.hasFixedSession && EVENT_WORDS.test(title)) return { type: "EVENT", confidence: "HIGH", reason: "Самостоятельное мероприятие с сеансом" };
  const named = SERVICES.find((service) => service.pattern.test(title));
  if (named) return { type: "OFFER", confidence: "HIGH", reason: named.reason, productType: named.productType };
  if (input.hasFixedSession) return { type: "EVENT", confidence: "MEDIUM", reason: "Есть фиксированный сеанс, требуется проверка смысла публикации" };
  const mentioned = SERVICES.find((service) => service.pattern.test(description));
  if (mentioned) return { type: "OFFER", confidence: "MEDIUM", reason: mentioned.reason, productType: mentioned.productType };
  return { type: "REVIEW", confidence: "LOW", reason: "Недостаточно данных; ссылка на билеты сама по себе не определяет тип" };
}
