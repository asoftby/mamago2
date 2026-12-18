/** One wording for a package component's change rule: public offer page and party builder. */
export function packageComponentRuleLabel(policy: string | null | undefined): string {
  switch (policy) {
    case "REQUIRED": return "Обязательный";
    case "REMOVABLE_NO_REFUND": return "Можно убрать, цена не меняется";
    case "REMOVABLE_FIXED_CREDIT": return "Можно убрать со скидкой";
    default: return "Изменение по согласованию";
  }
}
