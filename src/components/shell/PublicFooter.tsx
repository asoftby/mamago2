import Link from "next/link";
import { Copyright } from "@/components/icons/solar";
import { CookieSettingsFooterLink } from "@/components/shell/CookieSettingsFooterLink";
import { FooterLogoLink } from "@/components/shell/FooterLogoLink";
import { FooterSocialLinks } from "@/components/shell/FooterSocialLinks";
import {
  FOOTER_META_TEXT_CLASS,
  FooterPrimaryNavigation,
} from "@/components/shell/FooterPrimaryNavigation";
import { Container } from "@/components/ui/Container";
import type { FooterLegalLink } from "@/lib/pages/footerLegalLinks";
import { cn } from "@/lib/utils";

/** Высота PlaceStickyActionBar / EventStickyActionBar mobile + 45px зазор до копирайта */
const STICKY_CTA_FOOTER_PAD =
  "pb-[calc(46px+1.25rem+45px+env(safe-area-inset-bottom))]";

/**
 * Floating PlanStickyCounter on /me/plan: button 62px + same bottom inset as the bar
 * (`max(1.25rem, safe-area, --beta-tip-clearance-*)`) + 45px gap to copyright.
 * Must track beta-tip CSS vars — a fixed 120px left the bar covering footer nav when the tip lifts it.
 */
const PLAN_STICKY_FOOTER_PAD =
  "pb-[calc(62px+45px+max(1.25rem,env(safe-area-inset-bottom,0px),var(--beta-tip-clearance-mobile,0px),var(--beta-tip-clearance-desktop,0px)))]";

/** Заголовок колонки — тёмный текст того же цвета, что раньше был у ссылок. */
const FOOTER_HEADING_CLASS =
  "text-[14px] font-normal text-[#3A332B]";

/** Ссылки — серый оттенок прежних заголовков, усиленный до WCAG AA (≥4.5:1), 14px. */
const FOOTER_LINK_CLASS =
  "flex min-h-11 items-center rounded-sm text-[14px] leading-[1.35] text-[rgba(20,18,16,0.6)] no-underline transition-colors md:min-h-0 " +
  "hover:text-primary hover:no-underline " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F2EA]";

type PublicFooterProps = {
  /** Только опубликованные документы: без публикации ссылки в подвале нет. */
  legalLinks?: FooterLegalLink[];
  /** Детальная страница со sticky CTA снизу — ровно 45px между копирайтом и баром */
  withStickyCtaClearance?: boolean;
  /** Full My Plan page has a fixed add-task bar on both desktop and mobile. */
  withPlanStickyClearance?: boolean;
};

export function PublicFooter({ legalLinks = [], withStickyCtaClearance = false, withPlanStickyClearance = false }: PublicFooterProps) {
  // Редизайн выходит с 2027 годом, дальше год сменяется сам.
  const currentYear = Math.max(2027, new Date().getFullYear());

  return (
    <footer className="border-t bg-[#F6F2EA]">
      <Container
        className={cn(
          "pt-12 md:pt-16",
          withPlanStickyClearance
            ? PLAN_STICKY_FOOTER_PAD
            : withStickyCtaClearance
              ? cn(STICKY_CTA_FOOTER_PAD, "lg:pb-16")
              // В конце страницы нижний бар спрятан и beta-плашка стоит на его месте, поэтому под неё
              // хватает 12px: зазор до копирайта выходит таким же, как от копирайта до соцсетей.
              : "pb-4 max-md:[body:has([data-beta-tip])_&]:pb-3 md:pb-[105px]",
        )}
      >
        <nav aria-label="Футер" className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-12">
          {/* Column 1 */}
          <div className="flex flex-col gap-3.5">
            <h2 className={FOOTER_HEADING_CLASS}>Проект</h2>
            <div className="flex flex-col md:gap-2.5">
              <a
                href="https://probusiness.io/experience/12467-bylo-mnogo-oshibok-noluchshe-delat-chem-sidet-nameste-ichego-to-zhdat-muzh-izhena-poshli-protiv-mass-marketa-irazvivayut-biznes-nasemeynom-dosuge.html"
                target="_blank"
                rel="nofollow noopener noreferrer"
                className={FOOTER_LINK_CLASS}
              >
                О нас
              </a>
            </div>
          </div>

          {/* Column 2 */}
          <div className="flex flex-col gap-3.5">
            <h2 className={FOOTER_HEADING_CLASS}>Партнёрам</h2>
            <div className="flex flex-col md:gap-2.5">
              <Link href="/business/onboarding" className={FOOTER_LINK_CLASS}>Бизнес-аккаунт</Link>
            </div>
          </div>

          {/* Column 3 */}
          <div className="flex flex-col gap-3.5">
            <h2 className={FOOTER_HEADING_CLASS}>Помощь</h2>
            <div className="flex flex-col md:gap-2.5">
              <a
                href="https://t.me/shapovalovalexey"
                target="_blank"
                rel="noopener noreferrer"
                className={FOOTER_LINK_CLASS}
              >
                Сообщить о проблеме
              </a>
            </div>
          </div>

          {/* Column 4 */}
          <div className="flex flex-col gap-3.5">
            <h2 className={FOOTER_HEADING_CLASS}>Информация</h2>
            <div className="flex flex-col md:gap-2.5">
              {legalLinks.map((link) => (
                <Link key={link.href} href={link.href} className={FOOTER_LINK_CLASS}>{link.title}</Link>
              ))}
              <CookieSettingsFooterLink className={FOOTER_LINK_CLASS} />
            </div>
          </div>
        </nav>

        {/* Bottom: строка 1 — лого слева, соцсети справа; строка 2 — копирайт по центру */}
        <div className="flex flex-col gap-2 pt-8 border-t">
          <div className="flex w-full flex-col items-center gap-3 min-[769px]:grid min-[769px]:grid-cols-[1fr_auto_1fr]">
            <FooterLogoLink />
            <FooterPrimaryNavigation />
            <div className="flex shrink-0 justify-center min-[769px]:justify-self-end">
              <FooterSocialLinks />
            </div>
          </div>
          <p className={cn("flex w-full items-center justify-center gap-1 text-center", FOOTER_META_TEXT_CLASS)}>
            <Copyright aria-label="©" className="size-[12.92px] shrink-0" strokeWidth={2} />
            <span>{currentYear} made in Belarus with 🧡</span>
          </p>
        </div>
      </Container>
    </footer>
  );
}
