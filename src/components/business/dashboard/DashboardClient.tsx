"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { BusinessOnboardingSnapshot } from "@/lib/business/onboardingProgress";
import { shouldAutoOpenBusinessTour } from "@/lib/business/shouldAutoOpenBusinessTour";
import Link from "next/link";
import { ChevronRight, CirclePlay } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { ru } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { BusinessSurfaceCard } from "@/components/business/ui/BusinessSurfaceCard";
import { formatPrice } from "@/lib/formatters/format-price";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { DepositTopUpTrigger } from "@/components/business/billing/DepositTopUpTrigger";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { DashboardActionStack } from "@/components/business/dashboard/DashboardActionStack";
import { DashboardPeriodSwitcher } from "@/components/business/dashboard/DashboardPeriodSwitcher";
import { NewBusinessDashboard } from "@/components/business/dashboard/NewBusinessDashboard";
import {
  BusinessOnboardingTour,
  sendBusinessOnboardingAction,
} from "@/components/business/dashboard/BusinessOnboardingTour";
import { BusinessReputationBlock } from "@/components/business/dashboard/BusinessReputationBlock";
import { BusinessTelegramStatusRow } from "@/components/business/notifications/BusinessTelegramStatusRow";
import { DailyFreeBoostCard } from "@/components/business/dashboard/DailyFreeBoostCard";
import { TableContainer } from "@/components/ui/table";
import type { DashboardPeriod } from "@/server/services/business/businessWorkspace.service";
import { BUSINESS_DASHBOARD_MVP } from "@/config/businessDashboardMvp";

// ── Types ─────────────────────────────────────────────────────────────────────

export type DashboardData = {
  onboarding: BusinessOnboardingSnapshot;
  onboardingPublicHref: string | null;
  // Business identity
  businessName: string;
  legalName?: string | null;
  city?: string | null;
  /** When present and APPROVED, settings link shows «✓ Верифицирован». */
  verificationStatus?: "DRAFT" | "PENDING" | "APPROVED" | "REJECTED";
  // Balance
  depositBalance: number;
  periodSpend: number;
  lowBalanceThreshold: number;
  // Leads
  periodLeadCount: number;
  newBookingCount: number;
  totalCtaClicks: number;
  // Publications
  activePromotionCount: number;
  totalPublications: number;
  pausedPromotionCount: number;
  dailyFreeBoost: {
    availableToday: boolean;
    nextFreeAt: string | null;
    candidates: Array<{
      id: string;
      title: string;
      publicationType: "EVENT" | "OFFER";
      coverImageUrl: string | null;
      activeBoostUntil: string | null;
      activeFreeBoostUntil: string | null;
      eligible: boolean;
      reason: string | null;
    }>;
    boost: null | {
      id: string;
      publicationId: string;
      publicationType: "EVENT" | "OFFER";
      publicationTitle: string;
      startAt: string;
      endAt: string;
      metrics: { views: number; saves: number; planAdds: number; ctaClicks: number };
    };
  };
  // Inbox preview
  inboxPreview: Array<{
    id: string;
    title: string;
    type: string;
    createdAt: string;
    seenAt: string | null;
  }>;
  // Next actions
  nextActions: Array<{ label: string; href: string; cta: string }>;
  // Publications table
  topPublications: Array<{
    id: string;
    title: string;
    type: "event" | "offer";
    metrics: { views: number; saves: number; planAdds: number; ctaClicks: number };
    status: string;
  }>;
  // hrefs
  hrefs: {
    deposit: string;
    leads: string;
    publications: string;
    promotion: string;
    bookings: string;
    inquiries: string;
    newPublication: string;
    settings: string;
  };
};

// ── Balance Panel (sticky right) ──────────────────────────────────────────────

function BalancePanel({
  balance,
  periodSpend,
  lowBalanceThreshold,
  depositHref,
  promotionHref,
}: {
  balance: number;
  periodSpend: number;
  lowBalanceThreshold: number;
  depositHref: string;
  promotionHref: string;
}) {
  const isEmpty = balance <= 0;
  const isLow = !isEmpty && balance < lowBalanceThreshold;

  return (
    <BusinessSurfaceCard
      tone="default"
      className="flex flex-col gap-5 p-6"
    >
      <p className="text-xs font-semibold uppercase tracking-widest text-stone-400">Баланс</p>

      {/* Balance amount */}
      <div>
        <p className="text-4xl font-semibold tracking-tight text-stone-950">
          {renderCurrencyText(formatPrice(balance, { hideZero: true }), { iconSize: "xs" })}
        </p>

        {isEmpty ? (
          <p className="mt-2 text-sm text-stone-950">
            Недостаточно средств для продвижения
          </p>
        ) : (
          <p className="mt-2 text-sm text-stone-500">
            Потрачено за период:{" "}
            <span className="font-medium text-stone-700">{formatPrice(periodSpend)}</span>
          </p>
        )}
      </div>

      {/* Low balance warning */}
      {isLow && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-primary">
          ⚠️ Баланс заканчивается
        </div>
      )}

      {/* CTA */}
      <DepositTopUpTrigger
        balance={balance}
        lowBalanceThreshold={lowBalanceThreshold}
        promotionHref={promotionHref}
        variant={isEmpty || isLow ? "warning" : "primary"}
        label="Пополнить баланс"
        className="w-full justify-center"
      />
    </BusinessSurfaceCard>
  );
}

// ── KPI Card: Leads ───────────────────────────────────────────────────────────

function LeadsCard({
  leadCount,
  ctaClicks,
  leadsHref,
  publicationsHref,
}: {
  leadCount: number;
  ctaClicks: number;
  leadsHref: string;
  publicationsHref: string;
}) {
  const isEmpty = leadCount === 0 && ctaClicks === 0;

  return (
    <div data-business-tour-target="leads" className="h-full">
    <BusinessSurfaceCard tone={isEmpty ? "default" : "success"} className="flex h-full flex-col gap-4 p-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-stone-400">Лиды и обращения</p>

      {isEmpty ? (
        <div>
          <p className="text-2xl font-semibold text-stone-400">Пока нет лидов</p>
          <p className="mt-2 text-sm leading-relaxed text-stone-500">
            Добавьте CTA или запустите продвижение, чтобы начать получать обращения
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-stone-950">{leadCount}</span>
            <span className="text-sm text-stone-500">лидов</span>
          </div>
          {ctaClicks > 0 && (
            <div className="flex items-baseline gap-2">
              <span className="text-xl font-semibold text-stone-700">{ctaClicks}</span>
              <span className="text-sm text-stone-500">переходов по CTA</span>
            </div>
          )}
        </div>
      )}

      <Link
        href={isEmpty ? publicationsHref : leadsHref}
        className="mt-auto inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 hover:border-stone-300 self-start"
      >
        {isEmpty ? "Настроить публикации" : "Открыть заявки"}
      </Link>
    </BusinessSurfaceCard>
    </div>
  );
}

// ── KPI Card: Publications ────────────────────────────────────────────────────

function PublicationsCard({
  activePromotions,
  totalPublications,
  paused,
  promotionHref,
  newPublicationHref,
}: {
  activePromotions: number;
  totalPublications: number;
  paused: number;
  promotionHref: string;
  newPublicationHref: string;
}) {
  const noPublications = totalPublications === 0;
  const noPromotion = totalPublications > 0 && activePromotions === 0;

  return (
    <div data-business-tour-target="publications" className="h-full">
    <BusinessSurfaceCard className="flex h-full flex-col gap-4 p-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-stone-400">
        {BUSINESS_DASHBOARD_MVP.businessPaidPromotionUiEnabled
          ? "Публикации и продвижение"
          : "Публикации"}
      </p>

      {noPublications ? (
        <div>
          <p className="text-2xl font-semibold text-stone-400">Нет публикаций</p>
          <p className="mt-2 text-sm text-stone-500">Создайте первую публикацию, чтобы начать получать спрос</p>
        </div>
      ) : !BUSINESS_DASHBOARD_MVP.businessPaidPromotionUiEnabled ? (
        <div className="space-y-2">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-stone-950">{totalPublications}</span>
            <span className="text-sm text-stone-500">публикаций</span>
          </div>
          <p className="text-sm text-stone-500">
            Следите за просмотрами, сохранениями и обращениями ниже.
          </p>
        </div>
      ) : noPromotion ? (
        <div className="space-y-2">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-stone-950">{totalPublications}</span>
            <span className="text-sm text-stone-500">публикаций</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-semibold text-stone-700">{activePromotions}</span>
            <span className="text-sm text-stone-500">активных продвижений</span>
          </div>
          <p className="text-sm text-stone-500">Action-based Promotion выключен; лиды бесплатны</p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-stone-950">{activePromotions}</span>
            <span className="text-sm text-stone-500">активных продвижений</span>
          </div>
          <p className="text-sm text-stone-500">
            Всего публикаций:{" "}
            <span className="font-medium text-stone-700">{totalPublications}</span>
            {paused > 0 && <span className="ml-2 text-stone-400">· {paused} на паузе</span>}
          </p>
        </div>
      )}

      {(noPublications || BUSINESS_DASHBOARD_MVP.businessPaidPromotionUiEnabled) && <Link
        href={noPublications ? newPublicationHref : promotionHref}
        className="mt-auto inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 hover:border-stone-300 self-start"
      >
        {noPublications
          ? "Создать публикацию"
          : noPromotion
            ? "Promotion недоступен"
            : "История Promotion"}
      </Link>}
    </BusinessSurfaceCard>
    </div>
  );
}

// ── Secondary: Inbox preview ──────────────────────────────────────────────────

function InboxPreviewBlock({
  items,
  bookingsHref,
}: {
  items: DashboardData["inboxPreview"];
  bookingsHref: string;
}) {
  return (
    <BusinessSurfaceCard className="flex flex-col gap-4 p-6 min-h-[196px]">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-stone-800">Что нового в mamaGo</p>
        <Link
        href={bookingsHref}
        className="text-xs text-stone-400 hover:text-stone-600 transition"
      >
        Все входящие →
      </Link>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-stone-400">Нет новых сообщений</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="flex items-start gap-2.5">
              <span className="mt-0.5 text-base leading-none">
                {item.type === "NEWS" ? "📰" : "📣"}
              </span>
              <div className="min-w-0">
                <p
                  className={cn(
                    "text-sm leading-snug text-stone-800 line-clamp-1",
                    !item.seenAt && "font-semibold",
                  )}
                >
                  {item.title}
                </p>
                <p className="mt-0.5 text-xs text-stone-400">
                  {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true, locale: ru })}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

    </BusinessSurfaceCard>
  );
}

// ── Secondary: Next actions ───────────────────────────────────────────────────

function NextActionsBlock({ actions }: { actions: DashboardData["nextActions"] }) {
  return (
    <BusinessSurfaceCard className="flex flex-col gap-4 p-6">
      <p className="text-sm font-semibold text-stone-800">Что сделать дальше</p>

      <div className="space-y-3">
        {actions.map((action, i) => (
          <div
            key={i}
            className="flex items-start justify-between gap-3 rounded-xl border border-stone-100 bg-stone-50/60 p-3"
          >
            <p className="text-sm text-stone-700 leading-snug">{action.label}</p>
            <Link
              href={action.href}
              className="shrink-0 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 whitespace-nowrap"
            >
              {action.cta}
            </Link>
          </div>
        ))}
      </div>
    </BusinessSurfaceCard>
  );
}

// ── Publications table ────────────────────────────────────────────────────────

function PublicationsSection({
  items,
  publicationsHref,
}: {
  items: DashboardData["topPublications"];
  publicationsHref: string;
}) {
  const hasEvents = items.some((item) => item.type === "event");
  const hasOffers = items.some((item) => item.type === "offer");
  const actionColumnLabel = hasEvents && hasOffers
    ? "В план / Действия"
    : hasEvents
      ? "Добавили в план"
      : "Действия";

  return (
    <BusinessSurfaceCard className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm font-semibold text-stone-800">Публикации за период</p>
        <Link href={publicationsHref} className="text-xs text-stone-400 hover:text-stone-600 transition">
          Все публикации →
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm font-medium text-stone-500">Пока нет данных</p>
          <p className="max-w-xs text-sm text-stone-400">
            Когда появятся просмотры и лиды, здесь будет видно эффективность публикаций
          </p>
          <Link
            href={publicationsHref}
            className="mt-2 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100"
          >
            Открыть публикации
          </Link>
        </div>
      ) : (
        <TableContainer minWidthClassName="min-w-[760px]" scrollLabel="Таблица публикаций, прокручивается по горизонтали">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-100">
                <th className="pb-3 text-left text-xs font-medium text-stone-400">Название</th>
                <th className="w-36 pb-3 text-center text-xs font-medium text-stone-400">Показы</th>
                <th className="w-36 pb-3 text-center text-xs font-medium text-stone-400">{actionColumnLabel}</th>
                <th className="w-36 pb-3 text-center text-xs font-medium text-stone-400">Сохранения</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-50">
              {items.map((pub) => (
                <tr key={pub.id} className="group">
                  <td className="py-3 pr-4">
                    <p className="font-medium text-stone-800 line-clamp-1 group-hover:text-stone-950">
                      {pub.title}
                    </p>
                    <p className="text-xs text-stone-400 capitalize">
                      {pub.type === "event" ? "Событие" : "Предложение"}
                    </p>
                  </td>
                  <td className="w-36 py-3 text-center tabular-nums text-stone-600">{pub.metrics.views}</td>
                  <td className="w-36 py-3 text-center tabular-nums font-medium text-stone-800">
                    {pub.type === "event" ? pub.metrics.planAdds : pub.metrics.ctaClicks}
                  </td>
                  <td className="w-36 py-3 text-center tabular-nums text-stone-600">
                    {pub.metrics.saves}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableContainer>
      )}
    </BusinessSurfaceCard>
  );
}

// ── Main client component ─────────────────────────────────────────────────────

interface DashboardClientProps {
  data: DashboardData;
  defaultPeriod?: DashboardPeriod;
  verificationBanner: ReactNode;
  assistant?: ReactNode;
}

export function DashboardClient({ data, defaultPeriod = "week", verificationBanner, assistant }: DashboardClientProps) {
  const [period, setPeriod] = useState<DashboardPeriod>(defaultPeriod);
  // First cabinet visit only. Persist immediately so a refresh cannot reopen the
  // tour if `start` from the launchpad has not landed yet. Manual replay stays
  // available via «Возможности кабинета».
  const shouldAutoOpenTour = shouldAutoOpenBusinessTour(data.onboarding);
  const [tourOpen, setTourOpen] = useState(shouldAutoOpenTour);
  useEffect(() => {
    if (!shouldAutoOpenTour) return;
    void sendBusinessOnboardingAction("tour_skip");
  }, [shouldAutoOpenTour]);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updatePeriod(nextPeriod: DashboardPeriod) {
    setPeriod(nextPeriod);
    const query = new URLSearchParams(searchParams.toString());
    query.set("period", nextPeriod);
    query.delete("from");
    query.delete("to");
    router.replace(`${pathname}?${query.toString()}`, { scroll: false });
  }

  function updateCustomRange(from: Date, to: Date) {
    const query = new URLSearchParams(searchParams.toString());
    query.set("period", "custom");
    query.set("from", from.toLocaleDateString("en-CA"));
    query.set("to", to.toLocaleDateString("en-CA"));
    router.replace(`${pathname}?${query.toString()}`, { scroll: false });
  }

  // A business with published content is not forced back into onboarding.
  // First-time businesses remain in the launchpad until they inspect their first public card.
  const isOnboarding = data.onboarding.showLaunchpad;

  return (
    <div className="space-y-6">
      {/* The same B2B header as Bookings; the onboarding tour keeps its anchor. */}
      <div data-business-tour="intro">
        <BusinessSectionHeader
          eyebrow="КАБИНЕТ"
          title="Панель управления"
          description="Обзор обращений, публикаций и результатов вашей организации."
          actions={
            <Link
              href={data.hrefs.settings}
              className="flex w-full min-h-10 flex-row items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:w-auto md:justify-start"
              title="Настройки бизнеса"
            >
              <span className="flex min-w-0 flex-col items-start gap-0.5">
                <span>
                  {data.legalName ?? data.businessName}
                  {data.city ? ` · ${data.city}` : ""}
                </span>
                {data.verificationStatus === "APPROVED" ? (
                  <span className="text-[11px] font-medium leading-none text-emerald-700">
                    ✓ Верифицирован
                  </span>
                ) : null}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
            </Link>
          }
        />
      </div>

      {/* Non-approved verification chip + tour; approved status lives in settings link. */}
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        {data.verificationStatus !== "APPROVED" ? verificationBanner : null}
        <button
          type="button"
          onClick={() => setTourOpen(true)}
          aria-label="Возможности кабинета — короткий обзор основных функций"
          className="inline-flex w-full max-w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-medium text-stone-800 transition hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:w-auto"
        >
          <CirclePlay className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Возможности кабинета</span>
        </button>
      </div>
      {/* Business Bot connection stays visible in either dashboard state. */}
      <BusinessTelegramStatusRow location="dashboard" />
      {assistant}

      {data.newBookingCount > 0 && (
        <Link
          href={data.hrefs.inquiries}
          className="flex min-h-14 items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white p-4 transition hover:border-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={`Новых записей: ${data.newBookingCount}. Открыть записи и заказы`}
        >
          <span className="text-sm font-semibold text-stone-900">
            Новых записей: <span className="tabular-nums">{data.newBookingCount}</span>
          </span>
          <span className="shrink-0 text-sm font-medium text-primary">
            Открыть записи и заказы →
          </span>
        </Link>
      )}

      {/* Mobile: full-width action below Telegram; desktop: first right-column item. */}
      {!isOnboarding && (
        <div data-business-tour="create" className="w-full lg:hidden">
          <DashboardActionStack
            promotionHref={data.hrefs.promotion}
            hasPublications={data.totalPublications > 0}
          />
        </div>
      )}

      {isOnboarding ? (
        <NewBusinessDashboard data={data} />
      ) : (
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-6">

        {/* ── LEFT: main content ─────────────────────────────────────────── */}
        <div className="min-w-0 flex-1 space-y-5">

          {/* Mobile-only: Balance + actions first */}
          <div className="lg:hidden space-y-3">
            {BUSINESS_DASHBOARD_MVP.businessBalanceUiEnabled && <BalancePanel
              balance={data.depositBalance}
              periodSpend={data.periodSpend}
              lowBalanceThreshold={data.lowBalanceThreshold}
              depositHref={data.hrefs.deposit}
              promotionHref={data.hrefs.promotion}
            />}
            {BUSINESS_DASHBOARD_MVP.businessDailyFreeBoostUiEnabled && (
              <DailyFreeBoostCard data={data.dailyFreeBoost} />
            )}
            {BUSINESS_DASHBOARD_MVP.businessReputationUiEnabled && <BusinessReputationBlock />}
          </div>

          {/* Inbox — full width, above KPI cards, reduced height */}
          <InboxPreviewBlock items={data.inboxPreview} bookingsHref={data.hrefs.bookings} />

          {/* Period switcher — below inbox, above KPI cards */}
          <DashboardPeriodSwitcher
            value={period}
            onChange={updatePeriod}
            onCustomRange={updateCustomRange}
          />

          {/* KPI row — 2 cards */}
          <section data-business-tour="benefits" className="grid gap-4 sm:grid-cols-2">
            <PublicationsCard
              activePromotions={data.activePromotionCount}
              totalPublications={data.totalPublications}
              paused={data.pausedPromotionCount}
              promotionHref={data.hrefs.promotion}
              newPublicationHref={data.hrefs.newPublication}
            />
            <LeadsCard
              leadCount={data.periodLeadCount}
              ctaClicks={data.totalCtaClicks}
              leadsHref={data.hrefs.leads}
              publicationsHref={data.hrefs.publications}
            />
          </section>

          {/* Publications performance */}
          <PublicationsSection
            items={data.topPublications}
            publicationsHref={data.hrefs.publications}
          />


        </div>

        {/* ── RIGHT: sticky Balance panel + actions (desktop only) ──────── */}
        <div className="hidden lg:block w-[300px] shrink-0 border-l border-stone-200/70 pl-6">
          <div className="sticky top-6 space-y-3">
            <div data-business-tour="create">
              <DashboardActionStack
                promotionHref={data.hrefs.promotion}
                hasPublications={data.totalPublications > 0}
              />
            </div>
            {BUSINESS_DASHBOARD_MVP.businessBalanceUiEnabled && <BalancePanel
              balance={data.depositBalance}
              periodSpend={data.periodSpend}
              lowBalanceThreshold={data.lowBalanceThreshold}
              depositHref={data.hrefs.deposit}
              promotionHref={data.hrefs.promotion}
            />}
            {BUSINESS_DASHBOARD_MVP.businessDailyFreeBoostUiEnabled && (
              <DailyFreeBoostCard data={data.dailyFreeBoost} />
            )}
            {BUSINESS_DASHBOARD_MVP.businessReputationUiEnabled && <BusinessReputationBlock />}
          </div>
        </div>

      </div>
      )}
      <BusinessOnboardingTour open={tourOpen} onClose={() => setTourOpen(false)} />
    </div>
  );
}
