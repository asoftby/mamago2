import "server-only";
import { render } from "@react-email/render";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import { resolveEmailCtaUrl } from "@/features/email/lib/email-cta-url";
import { validateWelcomeBinding, type WelcomeBindingCandidate } from "@/features/email-studio/lib/welcome-binding-policy";
import { getWelcomeBinding } from "./welcome-binding.service";
import { renderEmailSubject, renderEmailTextTokens, renderEmailTemplateToReact, type EmailTemplateRenderContext } from "./email-template-renderer";

export type WelcomeRenderInput = { userName?: string | null; ctaUrl: string };
export type RenderedWelcomeEmail = { subject: string; html: string; text: string };

export function buildWelcomeRenderContext(input: WelcomeRenderInput): EmailTemplateRenderContext | null {
  const resolved = resolveEmailCtaUrl(input.ctaUrl);
  if (!resolved) return null;
  try {
    const url = new URL(resolved);
    const origin = new URL(getCanonicalPublicAppUrl()).origin;
    if (url.protocol !== "https:" || url.username || url.password ||
        (url.origin !== origin && url.origin !== "https://mamago.by")) return null;
    const name = input.userName?.trim() || null;
    const replyTo = process.env.EMAIL_REPLY_TO?.trim() ?? "";
    return {
      user: { firstName: name?.split(/\s+/)[0] ?? null, fullName: name },
      city: { name: null },
      links: { homeUrl: url.href },
      plan: { date: null },
      brand: { name: "mamaGo", supportEmail: /^[^\s<>@]+@[^\s<>@]+$/.test(replyTo) ? replyTo : "support@mamago.by" },
    };
  } catch {
    return null;
  }
}

/** Shared by actual delivery and immutable snapshot preview. */
export async function renderBoundWelcomeVersion(candidate: WelcomeBindingCandidate, input: WelcomeRenderInput): Promise<RenderedWelcomeEmail | null> {
  const document = validateWelcomeBinding(candidate);
  const context = buildWelcomeRenderContext(input);
  if (!document || !context) return null;
  if (!document.blocks.some((block) => (block.type === "hero" || block.type === "cta") &&
      /^\{\{\s*links\.homeUrl\s*\}\}$/.test(block.buttonUrl) && renderEmailTextTokens(block.buttonLabel, context))) return null;
  const subject = renderEmailSubject(candidate.subject, context);
  if (!subject.trim() || /[\x00-\x1f\x7f]/.test(subject) || subject.length > 255) return null;
  const tree = renderEmailTemplateToReact(document, context, { preheader: candidate.preheader });
  const html = await render(tree);
  const text = await render(tree, { plainText: true });
  return { subject, html, text };
}

/** Only resolution/rendering is caught; transport must remain outside the fallback boundary. */
export async function resolveWelcomeStudioEmail(input: WelcomeRenderInput): Promise<RenderedWelcomeEmail | null> {
  try {
    const candidate = await getWelcomeBinding();
    return candidate ? await renderBoundWelcomeVersion(candidate, input) : null;
  } catch {
    console.warn("[email-studio] welcome template unavailable; using existing fallback");
    return null;
  }
}
