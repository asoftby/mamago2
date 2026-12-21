import "server-only";
import { render } from "@react-email/render";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import { getBusinessInvitePublicBaseUrl } from "@/features/email/lib/business-invite-url";
import { resolveEmailCtaUrl } from "@/features/email/lib/email-cta-url";
import { validateScenarioBinding, SCENARIO_TEMPLATE, type TransactionalScenario, type WelcomeBindingCandidate } from "@/features/email-studio/lib/welcome-binding-policy";
import { getScenarioBinding } from "./welcome-binding.service";
import { renderEmailSubject, renderEmailTextTokens, renderEmailTemplateToReact, type EmailTemplateRenderContext } from "./email-template-renderer";

export type WelcomeRenderInput = {
  userName?: string | null;
  ctaUrl: string;
  inviterName?: string | null;
  businessName?: string;
  expiresInDays?: number;
};
export type RenderedWelcomeEmail = { subject: string; html: string; text: string };

export function buildWelcomeRenderContext(input: WelcomeRenderInput): EmailTemplateRenderContext | null {
  const resolved = resolveEmailCtaUrl(input.ctaUrl);
  if (!resolved) return null;
  try {
    const url = new URL(resolved);
    const origin = new URL(getCanonicalPublicAppUrl()).origin;
    if (url.protocol !== "https:" || url.username || url.password ||
        (url.origin !== origin && url.origin !== "https://mamago.by")) return null;
    return buildBaseContext(url.href, input.userName);
  } catch {
    return null;
  }
}

/** Create only non-secret fields after validating the scenario URL. */
function buildBaseContext(homeUrl: string, userName?: string | null): EmailTemplateRenderContext {
  const name = userName?.trim() || null;
  const replyTo = process.env.EMAIL_REPLY_TO?.trim() ?? "";
  return {
    user: { firstName: name?.split(/\s+/)[0] ?? null, fullName: name },
    city: { name: null },
    links: { homeUrl },
    plan: { date: null },
    brand: { name: "mamaGo", supportEmail: /^[^\s<>@]+@[^\s<>@]+$/.test(replyTo) ? replyTo : "support@mamago.by" },
  };
}

/** Shared by actual delivery and immutable snapshot preview. */
export async function renderBoundScenarioVersion(scenario: TransactionalScenario, candidate: WelcomeBindingCandidate, input: WelcomeRenderInput, preview = false): Promise<RenderedWelcomeEmail | null> {
  const document = validateScenarioBinding(scenario, candidate);
  const context = scenario === "WELCOME_EMAIL" ? buildWelcomeRenderContext(input) :
    scenario === "BUSINESS_INVITE" || scenario === "FAMILY_INVITE" ? buildInviteContext(scenario, input, preview) :
      buildAuthContext(scenario, input.ctaUrl, preview);
  if (!document || !context) return null;
  if (!document.blocks.some((block) => (block.type === "hero" || block.type === "cta") &&
      /^\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}$/.exec(block.buttonUrl)?.[1] === SCENARIO_TEMPLATE[scenario].cta && renderEmailTextTokens(block.buttonLabel, context))) return null;
  const subject = renderEmailSubject(candidate.subject, context);
  if (!subject.trim() || /[\x00-\x1f\x7f]/.test(subject) || subject.length > 255) return null;
  const tree = renderEmailTemplateToReact(document, context, { preheader: candidate.preheader });
  const html = await render(tree);
  const text = await render(tree, { plainText: true });
  return { subject, html, text };
}

/** Only resolution/rendering is caught; transport must remain outside the fallback boundary. */
export async function resolveScenarioStudioEmail(scenario: TransactionalScenario, input: WelcomeRenderInput): Promise<RenderedWelcomeEmail | null> {
  try {
    const candidate = await getScenarioBinding(scenario);
    return candidate ? await renderBoundScenarioVersion(scenario, candidate, input) : null;
  } catch {
    console.warn("[email-studio] transactional template unavailable; using existing fallback");
    return null;
  }
}

/** The local HTTP editor uses a synthetic HTTPS preview; DEV/PROD use their own origin. */
export function getScenarioPreviewOrigin(scenario?: TransactionalScenario): string {
  try {
    const url = new URL(scenario === "BUSINESS_INVITE" ? getBusinessInvitePublicBaseUrl() : getCanonicalPublicAppUrl());
    if (url.protocol === "https:" && !url.username && !url.password) return url.origin;
  } catch {
    // Keep preview available when the local public URL is not configured.
  }
  return "https://mamago.by";
}

function buildAuthContext(scenario: "VERIFY_EMAIL" | "RESET_PASSWORD", ctaUrl: string, preview: boolean): EmailTemplateRenderContext | null {
  try {
    const url = new URL(ctaUrl);
    const origin = preview ? getScenarioPreviewOrigin() : new URL(getCanonicalPublicAppUrl()).origin;
    const prefix = scenario === "VERIFY_EMAIL" ? "/api/auth/verify-email/" : "/reset-password/";
    const token = url.pathname.slice(prefix.length);
    if (url.protocol !== "https:" || url.origin !== origin || url.username || url.password ||
        url.search || url.hash || !url.pathname.startsWith(prefix) ||
        !(preview ? token === "demo-token" : /^[a-f0-9]{64}$/.test(token))) return null;
    const context = buildWelcomeRenderContext({ ctaUrl: origin });
    if (!context) return null;
    context.links = { homeUrl: origin, ...(scenario === "VERIFY_EMAIL" ? { verifyEmailUrl: url.href } : { resetPasswordUrl: url.href }) };
    return context;
  } catch {
    return null;
  }
}
function buildInviteContext(scenario: "BUSINESS_INVITE" | "FAMILY_INVITE", input: WelcomeRenderInput, preview: boolean): EmailTemplateRenderContext | null {
  try {
    const url = new URL(input.ctaUrl);
    const business = scenario === "BUSINESS_INVITE";
    const origin = preview ? getScenarioPreviewOrigin(scenario) : new URL(business ? getBusinessInvitePublicBaseUrl() : getCanonicalPublicAppUrl()).origin;
    const path = business ? "/invite/business" : "/invite/family";
    const token = url.searchParams.get("token");
    const validToken = token && (preview ? token === "demo-token" :
      business ? /^[a-f0-9]{64}$/.test(token) : /^[A-Za-z0-9_-]{43}$/.test(token));
    if (url.protocol !== "https:" || url.origin !== origin || url.username || url.password ||
        url.pathname !== path || url.hash || !validToken || url.search !== "?token=" + token) return null;
    const context = buildBaseContext(origin);
    context.links = { homeUrl: origin, ...(business ? { businessInviteUrl: url.href } : { familyInviteUrl: url.href }) };
    const inviterName = input.inviterName?.trim() || null;
    if (business) {
      if (!input.businessName?.trim() || !Number.isSafeInteger(input.expiresInDays) || (input.expiresInDays ?? 0) <= 0) return null;
      context.invite = { inviterName, businessName: input.businessName.trim(), expiresInDays: String(input.expiresInDays) };
    } else {
      context.invite = { inviterName };
    }
    return context;
  } catch {
    return null;
  }
}

export const renderBoundWelcomeVersion = (candidate: WelcomeBindingCandidate, input: WelcomeRenderInput) =>
  renderBoundScenarioVersion("WELCOME_EMAIL", candidate, input);
export const resolveWelcomeStudioEmail = (input: WelcomeRenderInput) => resolveScenarioStudioEmail("WELCOME_EMAIL", input);
