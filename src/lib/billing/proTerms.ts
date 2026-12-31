/** The one list of PRO terms on sale: how long each lasts and what it gives on top. */
export const PRO_TERMS = {
  business_pro_yearly: { months: 12, period: "Год", adBonus: "50.00" },
  business_pro_quarter: { months: 3, period: "3 месяца", adBonus: null },
} as const;

export type ProSaleCode = keyof typeof PRO_TERMS;
export const PRO_SALE_CODES = Object.keys(PRO_TERMS) as ProSaleCode[];
/** The monthly plan is not sold any more; time already given on it (and free grants) still counts. */
export const PRO_PLAN_CODES: string[] = [...PRO_SALE_CODES, "business_pro"];

export const proTerm = (code: string) => (code in PRO_TERMS ? PRO_TERMS[code as ProSaleCode] : null);
/** How many months one payment of a plan covers. */
export const planMonths = (code: string, interval: "MONTH" | "YEAR") => proTerm(code)?.months ?? (interval === "YEAR" ? 12 : 1);

/** Как называем тариф на главной и в профиле кабинета. */
export const planLabel = (name: string) => (name === "FREE" ? "Free" : name);
/** Подпись кнопки тарифа там же. */
export const planActionLabel = (plan: { name: string; action: string }) => (plan.name === "FREE" ? "Перейти на PRO" : plan.action);
