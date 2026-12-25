import { EmailTemplateDocumentSchema, type EmailTemplateDocument } from "./domain";

export const WELCOME_SCENARIO_KEY = "WELCOME_EMAIL";
export const TRANSACTIONAL_SCENARIOS = ["WELCOME_EMAIL", "VERIFY_EMAIL", "RESET_PASSWORD", "BUSINESS_INVITE", "FAMILY_INVITE"] as const;
export type TransactionalScenario = typeof TRANSACTIONAL_SCENARIOS[number];
export const SCENARIO_TEMPLATE = {
  WELCOME_EMAIL: { type: "WELCOME", cta: "links.homeUrl", title: "Приветственное письмо" },
  VERIFY_EMAIL: { type: "VERIFY_EMAIL", cta: "links.verifyEmailUrl", title: "Подтверждение email" },
  RESET_PASSWORD: { type: "RESET_PASSWORD", cta: "links.resetPasswordUrl", title: "Восстановление пароля" },
  BUSINESS_INVITE: { type: "BUSINESS_INVITE", cta: "links.businessInviteUrl", title: "Приглашение в команду бизнеса" },
  FAMILY_INVITE: { type: "FAMILY_INVITE", cta: "links.familyInviteUrl", title: "Приглашение в семью" },
} as const;
const COMMON_TOKENS = ["links.homeUrl", "brand.name", "brand.supportEmail"];
const HOME_TOKEN = /^\{\{\s*links\.homeUrl\s*\}\}$/;

export type WelcomeBindingCandidate = {
  publishedType: string | null;
  subject: string;
  preheader: string | null;
  blocksJson: unknown;
  template: { type: string; status: string };
};

function safeImage(value: string | undefined): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !/[{}\s]/.test(value);
  } catch {
    return false;
  }
}

function validTokens(value: string, allowed: ReadonlySet<string>): boolean {
  const pattern = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;
  for (const match of value.matchAll(pattern)) {
    if (!allowed.has(match[1])) return false;
  }
  return !/[{}]/.test(value.replace(pattern, ""));
}

/** Validate the immutable published snapshot, never the editable draft. */
export function validateScenarioBinding(scenario: TransactionalScenario, candidate: WelcomeBindingCandidate): EmailTemplateDocument | null {
  const definition = SCENARIO_TEMPLATE[scenario];
  const welcome = scenario === WELCOME_SCENARIO_KEY;
  const allowed = new Set([...COMMON_TOKENS, ...(welcome ? ["user.firstName", "user.fullName"] :
    scenario === "BUSINESS_INVITE" ? ["invite.inviterName", "invite.businessName", "invite.expiresInDays"] :
      scenario === "FAMILY_INVITE" ? ["invite.inviterName"] : [])]);
  const ctaToken = (value: string) => /^\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}$/.exec(value)?.[1] === definition.cta;
  if (candidate.publishedType !== definition.type || candidate.template.type !== definition.type ||
      candidate.template.status === "ARCHIVED") return null;
  if (!candidate.subject.trim() || /[\r\n]/.test(candidate.subject) ||
      !validTokens(candidate.subject, allowed) || !validTokens(candidate.preheader ?? "", allowed)) return null;
  const parsed = EmailTemplateDocumentSchema.safeParse(candidate.blocksJson);
  if (!parsed.success) return null;
  let hasCta = false;
  for (const block of parsed.data.blocks) {
    for (const [field, value] of Object.entries(block)) {
      if (typeof value !== "string") continue;
      if ((block.type === "hero" || block.type === "cta") && field === "buttonUrl" && ctaToken(value)) continue;
      if (!validTokens(value, allowed)) return null;
    }
    switch (block.type) {
      case "header":
        if (block.brandHref && !HOME_TOKEN.test(block.brandHref)) return null;
        if (!safeImage(block.logoUrl)) return null;
        break;
      case "hero":
        if (!safeImage(block.imageUrl)) return null;
        // falls through
      case "cta":
        if (welcome ? block.buttonUrl && !HOME_TOKEN.test(block.buttonUrl) :
          (block.buttonUrl || block.buttonLabel.trim()) && !ctaToken(block.buttonUrl)) return null;
        if (block.buttonLabel.trim() && ctaToken(block.buttonUrl)) hasCta = true;
        break;
      case "footer":
        if (block.showUnsubscribe || (block.supportEmail && block.supportEmail !== "{{brand.supportEmail}}")) return null;
        break;
    }
  }
  return hasCta ? parsed.data : null;
}

export function validateWelcomeBinding(candidate: WelcomeBindingCandidate): EmailTemplateDocument | null {
  return validateScenarioBinding(WELCOME_SCENARIO_KEY, candidate);
}
