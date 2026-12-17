import { pluralRu } from "@/lib/text/pluralRu";

/**
 * Which price the parent is looking at. The amounts come from the server draft
 * estimate (or, before a draft exists, from catalogue prices); this only names
 * the kind honestly:
 * - EXACT: every known price is fixed and nothing waits for the organiser;
 * - ESTIMATE: at least one price is a starting price ("от");
 * - QUOTE: the organiser has to name a price (a package change that needs
 *   approval, or a service priced on request); the parent confirms it later.
 */
export type PartyPriceKind = "EXACT" | "ESTIMATE" | "QUOTE";

export type PartyPriceInput = {
  minimumByn: number;
  hasFromPrices: boolean;
  /** Lines without a price: on request, or a package change waiting for a quote. */
  unknownCount: number;
};

export type PartyPriceView = { kind: PartyPriceKind; title: string; amount: string; hint: string | null };

const byn = (value: number) => value.toLocaleString("ru-RU") + " BYN";
const onRequest = (count: number) => count + " " + pluralRu(count, "услуга", "услуги", "услуг") + " по запросу";

export function partyPriceView(input: PartyPriceInput): PartyPriceView {
  const known = input.minimumByn > 0;
  if (input.unknownCount > 0) {
    return {
      kind: "QUOTE",
      title: "Стоимость согласуется",
      amount: known
        ? (input.hasFromPrices ? "От " : "") + byn(input.minimumByn) + " + " + onRequest(input.unknownCount)
        : "Стоимость уточняется",
      hint: "Часть цены пока неизвестна и уточняется у исполнителя.",
    };
  }
  if (input.hasFromPrices) {
    return {
      kind: "ESTIMATE",
      title: "Предварительная стоимость",
      amount: known ? "От " + byn(input.minimumByn) : "Стоимость уточняется",
      hint: "Точную цену подтвердит организатор.",
    };
  }
  return { kind: "EXACT", title: "Точная стоимость", amount: known ? byn(input.minimumByn) : "Бесплатно", hint: null };
}

/** Label of a package component's change rule, as the business set it. */
export function packageComponentRuleLabel(policy: string | null | undefined): string {
  switch (policy) {
    case "REQUIRED": return "Обязательный";
    case "REMOVABLE_NO_REFUND": return "Можно убрать, цена не меняется";
    case "REMOVABLE_FIXED_CREDIT": return "Можно убрать со скидкой";
    default: return "Изменение по согласованию";
  }
}
