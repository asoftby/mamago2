const LINK_PARAMS = ["tab", "kind", "request", "id", "view", "date", "status", "sort"] as const;

/** Отмечает, что компания уже выбрана по ссылке: без cookie страница не уйдёт в бесконечный переход. */
export const COMPANY_RESOLVED_PARAM = "company";

/** Параметры ссылки на заявку, которые переживают переключение компании. Остальное отбрасывается. */
export function buildBookingLinkQuery(params: Record<string, string | string[] | undefined>): URLSearchParams {
  const query = new URLSearchParams();
  for (const name of LINK_PARAMS) {
    const value = params[name];
    if (typeof value === "string" && value && value.length <= 128) query.set(name, value);
  }
  query.set(COMPANY_RESOLVED_PARAM, "1");
  return query;
}
