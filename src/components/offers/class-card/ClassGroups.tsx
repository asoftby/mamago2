"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronRight } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import type { ClassCardGroup, ClassCardReviews } from "@/lib/offers/classCard";
import { cn } from "@/lib/utils";
import { OfferReviewsList, REVIEWS_PANEL_ID } from "./OfferReviewsPanel";
import { TeacherAvatar, TeacherStack } from "./TeacherAvatar";

const SLIDE_MS = 300;

/** Строка группы: расписание, педагоги и цена «от». Открывает панель группы. */
export function ClassGroupRow({ group, onOpen }: { group: ClassCardGroup; onOpen: () => void }) {
  return (
    <button
      type="button"
      data-class-group={group.id}
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-2xl border border-border/60 bg-background p-4 text-left transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[15px] font-semibold text-foreground">{group.title}</span>
        {group.schedule ? <span className="mt-0.5 block text-[13px] text-muted-foreground">{group.schedule}</span> : null}
        <TeacherStack teachers={group.teachers} />
        {group.priceFrom ? (
          <span className="mt-2 block text-[15px] font-semibold text-foreground">{renderCurrencyText(group.priceFrom)}</span>
        ) : null}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

const SectionTitle = ({ children }: { children: ReactNode }) => (
  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{children}</h4>
);

const TARIFF_BACKGROUND = { TRIAL: "bg-green-50/80", PASS: "bg-[#EF8759]/10", SINGLE: "bg-muted/60" } as const;

export function ClassTariffRow({ label, price, kind }: { label: string; price: string; kind: keyof typeof TARIFF_BACKGROUND | null }) {
  return (
    <li className={cn("flex items-baseline justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm", TARIFF_BACKGROUND[kind ?? "SINGLE"])}>
      <span className="min-w-0 break-words">{label}</span>
      <span className="shrink-0 font-semibold">{renderCurrencyText(price)}</span>
    </li>
  );
}

/** Заголовок панели с кнопкой «Назад» и прокручиваемое содержимое. */
function SlidePanel({ title, subtitle, onBack, footer, children }: {
  title: string; subtitle: string; onBack: () => void; footer?: ReactNode; children: ReactNode;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <div className="flex shrink-0 items-center gap-3 border-b border-border/60 p-4">
        <Button ref={back} type="button" variant="outline" size="sm" className="shrink-0 rounded-full" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Назад
        </Button>
        <div className="min-w-0">
          <p className="truncate text-[17px] font-semibold">{title}</p>
          <p className="truncate text-[13px] text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5">{children}</div>
      {footer}
    </>
  );
}

/** Всё для решения по группе; кнопка внизу относится именно к ней. */
function ClassGroupPanel({ group, subtitle, onBack, cta }: {
  group: ClassCardGroup; subtitle: string; onBack: () => void; cta: ReactNode;
}) {
  return (
    <SlidePanel title={group.title} subtitle={subtitle} onBack={onBack} footer={
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-background p-4">
        {group.priceFrom ? (
          <div>
            <p className="text-xl font-semibold">{renderCurrencyText(group.priceFrom)}</p>
            <p className="text-xs text-muted-foreground">за выбранную группу</p>
          </div>
        ) : null}
        {cta}
      </div>
    }>
        <dl className="space-y-2.5 rounded-2xl bg-muted/50 p-4">
          {group.facts.map((fact) => (
            <div key={fact.label} className="flex items-baseline justify-between gap-4 text-sm">
              <dt className="shrink-0 text-muted-foreground">{fact.label}</dt>
              <dd className="min-w-0 break-words text-right font-medium">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {group.teachers.length > 0 ? (
          <div>
            <SectionTitle>Кто проводит</SectionTitle>
            <ul className="space-y-3">
              {group.teachers.map((teacher) => (
                <li key={teacher.id} className="flex items-center gap-3">
                  <TeacherAvatar name={teacher.name} photoUrl={teacher.photoUrl} className="h-12 w-12" />
                  <div className="min-w-0">
                    <p className="break-words text-[15px] font-semibold">{teacher.name}</p>
                    {teacher.details ? <p className="break-words text-[13px] text-muted-foreground">{teacher.details}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {group.tariffs.length > 0 ? (
          <div>
            <SectionTitle>Стоимость</SectionTitle>
            <ul className="space-y-2">
              {group.tariffs.map((tariff) => <ClassTariffRow key={tariff.id} {...tariff} />)}
            </ul>
          </div>
        ) : null}
    </SlidePanel>
  );
}

/**
 * Карточка, внутри которой выезжает панель группы или отзывов. Панель закрывает только эту карточку,
 * страница под ней не меняется. Содержимое под панелью недоступно с клавиатуры, пока она открыта.
 */
export function ClassGroupSlide({ groups, openId, onOpenChange, subtitle, renderCta, reviews, children, className }: {
  groups: readonly ClassCardGroup[];
  openId: string | null;
  onOpenChange: (id: string | null) => void;
  subtitle: string;
  renderCta: (group: ClassCardGroup) => ReactNode;
  reviews?: ClassCardReviews;
  children: ReactNode;
  className?: string;
}) {
  // Панель остаётся в DOM до конца анимации закрытия.
  const [shownId, setShownId] = useState(openId);
  const [entered, setEntered] = useState(false);
  if (openId !== null && openId !== shownId) setShownId(openId);
  const main = useRef<HTMLDivElement>(null);
  const lastId = useRef<string | null>(null);

  useEffect(() => {
    if (openId !== null) {
      lastId.current = openId;
      // Два кадра: браузер должен увидеть начальное положение, иначе панель появится рывком.
      let second = 0;
      const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setEntered(true)); });
      return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
    }
    if (lastId.current !== null) {
      // Фокус возвращается на строку группы, из которой открыли панель.
      const rows = main.current?.querySelectorAll<HTMLElement>("[data-class-group]") ?? [];
      Array.from(rows).find((row) => row.dataset.classGroup === lastId.current)?.focus({ preventScroll: true });
      lastId.current = null;
    }
    const timer = window.setTimeout(() => {
      setEntered(false);
      setShownId(null);
    }, SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [openId]);

  const group = groups.find((item) => item.id === shownId) ?? null;
  const shownReviews = shownId === REVIEWS_PANEL_ID ? reviews : undefined;
  return (
    <div className={cn("relative flex min-h-0 flex-col overflow-hidden", className)}>
      <div ref={main} inert={openId !== null} className="flex min-h-0 flex-1 flex-col">{children}</div>
      {group || shownReviews ? (
        <div
          role="region"
          aria-label={group?.title ?? "Отзывы"}
          data-testid="class-group-panel"
          onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onOpenChange(null); } }}
          className={cn(
            "absolute inset-0 z-10 flex flex-col bg-background shadow-[-12px_0_24px_rgba(20,18,16,0.12)] transition-transform duration-300 ease-out motion-reduce:transition-none",
            entered && openId !== null ? "translate-x-0" : "translate-x-full",
          )}
        >
          {group ? (
            <ClassGroupPanel group={group} subtitle={subtitle} onBack={() => onOpenChange(null)} cta={renderCta(group)} />
          ) : shownReviews ? (
            <SlidePanel title="Отзывы" subtitle={subtitle} onBack={() => onOpenChange(null)}>
              <OfferReviewsList reviews={shownReviews} />
            </SlidePanel>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
