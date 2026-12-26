import { z } from "zod";

export const subjectTypes = ["COMPANY", "SOLE_PROPRIETOR", "SELF_EMPLOYED_NPD"] as const;
export const registrationSchema = z.object({
  subjectType: z.enum(subjectTypes),
  unp: z.string().trim().regex(/^\d{9}$/, "УНП должен содержать 9 цифр"),
  legalName: z.string().trim().max(200).default(""),
  registrationFullName: z.string().trim().max(200).default(""),
  phone: z.string().min(1),
}).superRefine((value, ctx) => {
  const field = value.subjectType === "SELF_EMPLOYED_NPD" ? "registrationFullName" : "legalName";
  if (value[field].length < 2) ctx.addIssue({ code: "custom", path: [field], message: "Минимум 2 символа" });
});

// ИП — это и есть его публичное имя. Самозанятый остаётся частным лицом: «Имя Ф.».
export function defaultPublicName(value: z.output<typeof registrationSchema>) {
  if (value.subjectType === "COMPANY") return value.legalName;
  const selfEmployed = value.subjectType === "SELF_EMPLOYED_NPD";
  const fullName = (selfEmployed ? value.registrationFullName : value.legalName)
    .replace(/^\s*(ИП|Индивидуальный предприниматель)\s+/i, "")
    .trim();
  if (!selfEmployed) return `ИП ${fullName}`;
  const [surname, first] = fullName.split(/\s+/);
  return first ? `${first} ${surname[0]}.` : surname;
}

export type RegistrationIdentity = {
  subjectType: string; unp: string | null; legalName: string | null; registrationFullName: string | null;
};
export function businessPayerIdentity(business: RegistrationIdentity) {
  return {
    payerType: business.subjectType === "COMPANY" ? "LEGAL_ENTITY" : business.subjectType === "SOLE_PROPRIETOR" ? "SOLE_PROPRIETOR" : business.subjectType === "SELF_EMPLOYED_NPD" ? "SELF_EMPLOYED" : "UNSPECIFIED",
    legalName: business.subjectType === "SELF_EMPLOYED_NPD" ? business.registrationFullName ?? "" : business.legalName ?? "",
    unp: business.unp,
  };
}
export const NPD_SOURCE = "https://lkfl.portal.nalog.gov.by/web/guest/check_registration";

/** Legacy/linked business types are not valid editable OTHER payer types. */
export function normalizeOtherPayerType(value: unknown): "LEGAL_ENTITY" | "SOLE_PROPRIETOR" | "SELF_EMPLOYED" {
  return value === "SOLE_PROPRIETOR" || value === "SELF_EMPLOYED" ? value : "LEGAL_ENTITY";
}
