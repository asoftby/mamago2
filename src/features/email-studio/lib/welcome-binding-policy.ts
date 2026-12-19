import { EmailTemplateDocumentSchema, type EmailTemplateDocument } from "./domain";

export const WELCOME_SCENARIO_KEY = "WELCOME_EMAIL";
const ALLOWED_TOKENS = new Set(["user.firstName", "user.fullName", "links.homeUrl", "brand.name", "brand.supportEmail"]);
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

function validTokens(value: string): boolean {
  const pattern = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;
  for (const match of value.matchAll(pattern)) {
    if (!ALLOWED_TOKENS.has(match[1])) return false;
  }
  return !/[{}]/.test(value.replace(pattern, ""));
}

/** Validate the immutable published snapshot, never the editable draft. */
export function validateWelcomeBinding(candidate: WelcomeBindingCandidate): EmailTemplateDocument | null {
  if (candidate.publishedType !== "WELCOME" || candidate.template.type !== "WELCOME" ||
      candidate.template.status === "ARCHIVED") return null;
  if (!candidate.subject.trim() || /[\r\n]/.test(candidate.subject) ||
      !validTokens(candidate.subject) || !validTokens(candidate.preheader ?? "")) return null;
  const parsed = EmailTemplateDocumentSchema.safeParse(candidate.blocksJson);
  if (!parsed.success) return null;
  let hasCta = false;
  for (const block of parsed.data.blocks) {
    for (const value of Object.values(block)) {
      if (typeof value === "string" && !validTokens(value)) return null;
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
        if (block.buttonUrl && !HOME_TOKEN.test(block.buttonUrl)) return null;
        if (block.buttonLabel.trim() && HOME_TOKEN.test(block.buttonUrl)) hasCta = true;
        break;
      case "footer":
        if (block.showUnsubscribe || (block.supportEmail && block.supportEmail !== "{{brand.supportEmail}}")) return null;
        break;
    }
  }
  return hasCta ? parsed.data : null;
}
