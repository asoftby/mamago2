"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnalyticsDetailBeacon } from "@/components/analytics/AnalyticsDetailBeacon";
import { ClassBookingOverlay } from "@/components/offers/ClassBookingOverlay";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ModalCloseButton } from "@/components/ui/modal-close-button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import type { ClassCard, ClassCardGroup } from "@/lib/offers/classCard";
import { ClassOfferCard } from "./ClassOfferCard";
import { ClassRequestOverlay } from "./ClassRequestOverlay";

export type ClassQuickViewTarget = { id: string; title: string; href: string };

/**
 * Быстрый просмотр занятия в каталоге: решение и заявка без перехода на страницу предложения.
 * Данные запрашиваются один раз при открытии; при ошибке остаётся ссылка на страницу.
 */
export function ClassQuickView({ target, citySlug, onClose }: {
  target: ClassQuickViewTarget; citySlug: string; onClose: () => void;
}) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [card, setCard] = useState<ClassCard | null>(null);
  const [failed, setFailed] = useState(false);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [booking, setBooking] = useState<{ groupId: string | null } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/public/offers/${encodeURIComponent(target.id)}/class-card`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json() as { card: ClassCard };
        if (!controller.signal.aborted) setCard(data.card);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [target.id]);

  const renderCta = (group: ClassCardGroup | null) => {
    if (!card || card.action === "NONE") return null;
    if (card.action === "EXTERNAL" && card.externalUrl) {
      return <Button asChild className="rounded-full"><a href={card.externalUrl} target="_blank" rel="noopener noreferrer">Записаться на сайте</a></Button>;
    }
    if (card.action === "PAGE") return <Button asChild className="rounded-full"><Link href={target.href}>Подробнее</Link></Button>;
    return (
      <Button type="button" className="rounded-full" onClick={() => setBooking({ groupId: group?.id ?? null })}>
        {group ? "Отправить заявку" : "Записаться"}
      </Button>
    );
  };

  const content = (
    <>
      <AnalyticsDetailBeacon entityType="OFFER" entityId={target.id} vertical="CITY" citySlug={citySlug} />
      {card ? (
        <ClassOfferCard
          card={card}
          openGroupId={openGroupId}
          onOpenGroup={setOpenGroupId}
          renderCta={renderCta}
          className="flex-1"
          imageSlot={<ModalCloseButton type="button" onClick={onClose} className="absolute left-4 top-4 z-10" />}
          reviewsSlot={<Link href={target.href} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">Открыть страницу занятия</Link>}
        />
      ) : (
        <div className="space-y-4 p-6">
          <div className="flex items-start justify-between gap-3">
            <p className="text-lg font-semibold">{target.title}</p>
            <ModalCloseButton type="button" onClick={onClose} className="shrink-0" />
          </div>
          {failed ? (
            <div role="alert" className="space-y-3">
              <p className="text-sm text-muted-foreground">Не удалось загрузить карточку.</p>
              <Button asChild variant="outline"><Link href={target.href}>Открыть страницу занятия</Link></Button>
            </div>
          ) : <p role="status" className="h-64 animate-pulse rounded-2xl bg-muted p-4 text-sm text-muted-foreground">Загружаем…</p>}
        </div>
      )}
    </>
  );
  // Escape сначала закрывает панель группы, потом карточку.
  const onEscapeKeyDown = (event: KeyboardEvent) => {
    if (openGroupId === null) return;
    event.preventDefault();
    setOpenGroupId(null);
  };

  return (
    <>
      {isDesktop ? (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
          <DialogContent showCloseButton={false} onEscapeKeyDown={onEscapeKeyDown} aria-describedby={undefined}
            className="flex h-[85vh] w-[min(560px,85vw)] max-w-[min(560px,85vw)] flex-col gap-0 overflow-hidden rounded-3xl border border-border/60 p-0 shadow-2xl sm:max-w-[min(560px,85vw)]">
            <DialogTitle className="sr-only">{target.title}</DialogTitle>
            {content}
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
          <SheetContent side="bottom" showCloseButton={false} onEscapeKeyDown={onEscapeKeyDown} aria-describedby={undefined}
            className="flex h-[90dvh] max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom)]">
            <SheetTitle className="sr-only">{target.title}</SheetTitle>
            {content}
          </SheetContent>
        </Sheet>
      )}
      {card?.action === "REQUEST" ? (
        <ClassRequestOverlay open={booking !== null} onOpenChange={(open) => !open && setBooking(null)} card={card} groupId={booking?.groupId ?? null} />
      ) : null}
      {card?.action === "SLOTS" ? (
        <ClassBookingOverlay open={booking !== null} onOpenChange={(open) => !open && setBooking(null)}
          offerId={card.id} offerTitle={card.title} initialGroupId={booking?.groupId || undefined} />
      ) : null}
    </>
  );
}
