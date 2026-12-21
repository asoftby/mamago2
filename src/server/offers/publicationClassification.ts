/** Advisory classification only: never silently convert an existing publication. */
export type PublicationClassification = { type: "EVENT" | "OFFER" | "REVIEW"; confidence: "HIGH" | "MEDIUM" | "LOW"; reason: string; productType?: "PLACE_VISIT" | "REGULAR_ACTIVITY" | "PARTY_SERVICE" };
export function classifyPublication(input: { title: string; description?: string | null; hasFixedSession?: boolean; hasExternalTicketUrl?: boolean }): PublicationClassification {
  // A named event with a dated occurrence can advertise memberships too.
  if (input.hasFixedSession && /спектакль|концерт|выступление|мастер-класс|фестиваль/.test(input.title.toLowerCase())) return { type: "EVENT", confidence: "HIGH", reason: "Самостоятельное мероприятие с сеансом" };
  const content = `${input.title} ${input.description ?? ""}`.toLowerCase();
  if (/абонемент|регулярн(?:ые|ое|ый) занят|курс занятий/.test(content)) return { type: "OFFER", confidence: "HIGH", reason: "Регулярная услуга или абонемент", productType: "REGULAR_ACTIVITY" };
  if (/организац(?:ия|ию) (?:детского )?праздник|праздник под ключ/.test(content)) return { type: "OFFER", confidence: "HIGH", reason: "Услуга организации праздника", productType: "PARTY_SERVICE" };
  if (/посещени(?:е|я) (?:игрового|батутного|развлекательного) центр|входн(?:ой|ые) билет(?:ы)? в (?:игровой|батутный) центр/.test(content)) return { type: "OFFER", confidence: "HIGH", reason: "Посещение площадки", productType: "PLACE_VISIT" };
  if (input.hasFixedSession && /спектакль|концерт|выступление|мастер-класс|фестиваль/.test(content)) return { type: "EVENT", confidence: "HIGH", reason: "Самостоятельное мероприятие с сеансом" };
  if (input.hasFixedSession) return { type: "EVENT", confidence: "MEDIUM", reason: "Есть фиксированный сеанс, требуется проверка смысла публикации" };
  return { type: "REVIEW", confidence: "LOW", reason: "Недостаточно данных; ссылка на билеты сама по себе не определяет тип" };
}
