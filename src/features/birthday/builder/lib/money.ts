import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";

/** Цена на экране праздника: «BYN» из данных заменяется общим значком рубля. */
export const money = (label: string) => renderCurrencyText(normalizeUiCurrencyText(label), { iconSize: "text" });
