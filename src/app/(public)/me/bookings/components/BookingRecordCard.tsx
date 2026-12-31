"use client";

import { respondToTransfer } from "../transferAction";
import { useActionState, useState } from "react";
import Link from "next/link";
import { BookingStatus } from "@prisma/client";
import { ActivityTicketCard } from "@/components/activity/ActivityTicketCard";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { CalendarIcon, ChatIcon, PhoneIcon } from "@/components/icons/solar";
import type { ParentBookingItem } from "@/server/services/booking/parentBookings.service";
import { STATUS_TONE, childLabel, createdAtLabel, priceLabel, whenLabel, isPastBooking, statusTone } from "./bookingRecord";
import { FeedbackWidget } from "../FeedbackWidget";
import { PublicVisitReview } from "@/features/my-plan/components/v3/PublicVisitReview";
import { ROW_COVER_CLASS } from "@/components/events/rowCover";
import { CARD_META_CLASS, CARD_TITLE_CLASS } from "@/components/catalog/PublicCatalogCardCore";
import { ReviewStars } from "@/components/ui/stars";
import { ROW_EYEBROW } from "@/components/business/notifications/NotificationListItem";

type Props = {
  booking: ParentBookingItem;
};

export function BookingRecordCard({ booking }: Props) {
  // Свежая оценка из этой карточки или то, что пришло с сервера (в том числе после оценки в ленте).
  const [sent, setSent] = useState<{ rating: number; comment: string | null } | null>(null);
  const hasFeedback = sent !== null || booking.hasFeedback;
  const feedbackRating = sent?.rating ?? booking.feedbackRating;
  const feedbackComment = sent ? sent.comment : booking.feedbackComment;

  const [response, reply, sending] = useActionState(respondToTransfer, "");
  const { status, display, sessionChange } = booking;
  const tone = statusTone(booking);
  const past = isPastBooking(booking);
  const [open, setOpen] = useState(false);

  const isPending = status === BookingStatus.NEW;
  const isConfirmed = status === BookingStatus.CONFIRMED;
  const isCompleted = status === BookingStatus.COMPLETED;
  const isExpired = status === BookingStatus.EXPIRED;

  const publicHref = booking.publicHref;
  const phoneHref = booking.organizerPhone
    ? `tel:${booking.organizerPhone.replace(/[^\d+]/g, "")}`
    : null;
  const website = booking.organizerWebsite;
  // Что разрешено показывать, уже решил сервис: здесь только кнопки для того, что пришло.
  const links = [
    { label: "Telegram", url: booking.organizerTelegramUrl },
    { label: "Instagram", url: booking.organizerInstagramUrl },
    ...(booking.socialLinks ?? []),
    { label: "Сайт", url: website && /^https?:\/\//i.test(website) ? website : null },
  ].filter((link): link is { label: string; url: string } => Boolean(link.url));
  const showRoute = !past && (isConfirmed || (isPending && Boolean(booking.campShiftId)));
  const routeHref = !showRoute
    ? null
    : booking.mapUrl
      ? booking.mapUrl
      : booking.address
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(booking.address)}`
        : null;

  const chatHref = booking.directThreadId ? `/me/direct/${booking.directThreadId}` : null;
  // Expired request: let the customer write to the organizer themselves, if platform policy allows.
  const canWriteOrganizer = isExpired && !chatHref && booking.directAvailable && booking.directPublicationType;
  const when = [whenLabel(booking), childLabel(booking)].filter(Boolean).join(", ");
  const price = priceLabel(booking);
  const statusLabel = sessionChange ? "Сеанс отменён" : tone.label;
  const statusStyle = sessionChange ? STATUS_TONE.REJECTED : tone;
  const statusPill = <span className={`${ROW_EYEBROW} font-medium`} style={{ color: statusStyle.color, backgroundColor: statusStyle.background }}>{statusLabel}</span>;
  const place = [booking.placeName, booking.address].filter(Boolean).join(", ");
  const organizer = booking.organizerName === booking.placeName ? null : booking.organizerName;

  const cover = (size: string) => (
    <span className={`${size} flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#F6F1E9] text-[#857B71]`}>
      {booking.coverImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={booking.coverImageUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        <CalendarIcon className="h-6 w-6" />
      )}
    </span>
  );
  const pill = "flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-full px-5 text-[16px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]";
  const main = `${pill} bg-[#EF8759] text-white`;
  const soft = `${pill} bg-[#F6F1E9] text-[#141210]`;

  return (
    <article>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3.5 rounded-2xl py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]">
        {cover(ROW_COVER_CLASS)}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {statusPill}
          <span className={CARD_TITLE_CLASS}>{display.title}</span>
          <span className={CARD_META_CLASS}>{when}</span>
          {price ? <span className={`${CARD_META_CLASS} !text-[#141210]`}>{price}</span> : null}
          {feedbackRating != null ? <ReviewStars rating={feedbackRating} size="h-3.5 w-3.5" /> : null}
          {feedbackComment ? <span className={`${CARD_META_CLASS} line-clamp-2`}>{feedbackComment}</span> : null}
        </span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[92vh] max-w-md flex-col overflow-hidden bg-white p-0 pt-6" aria-describedby={undefined}>
          <div className="min-h-0 overflow-y-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <p className="flex min-h-11 items-center pr-12">{statusPill}</p>
            <div className="mt-3">
              <ActivityTicketCard
                coverOnly
                source={{
                  title: display.title,
                  imageUrl: booking.coverImageUrl,
                  priceMode: booking.bookingPrice?.totalByn ? "EXACT" : "UNKNOWN",
                  priceValue: booking.bookingPrice?.totalByn,
                }}
              />
            </div>
            <DialogTitle className="mt-5 text-left t-window text-[#141210]">{display.title}</DialogTitle>
            <p className="mt-3 text-[17px] font-medium text-[#141210]">{when}</p>
            {place ? <p className="mt-1 text-[16px] text-[#141210]">{place}</p> : null}
            {organizer ? <p className="mt-2 text-[14px] text-[#857B71]">Организатор: {organizer}</p> : null}
            {price && !booking.bookingPrice?.totalByn ? <p className="mt-1 text-[14px] text-[#857B71]">{price}</p> : null}

            {isPending && !past ? <p className="mt-3 text-[16px] text-[#5C544B]">{booking.campShiftId ? "Ожидаем ответа организатора, запись пока не подтверждена." : "Организатор подтвердит, и мы пришлём уведомление."}</p> : null}
            {isConfirmed && !past ? <p className="mt-3 text-[16px] text-[#5C544B]">Если планы изменились, предупредите организатора заранее.</p> : null}

            {sessionChange && <div className="mt-4 space-y-2 rounded-2xl bg-[#FBF1E6] p-4 text-[15px]">
              <strong>Исходный сеанс отменён</strong>
              {sessionChange.declined ? <p>Вы отказались от переноса. Свяжитесь с организатором.</p> :
                sessionChange.replacement ? <form action={reply} className="space-y-3">
                  <p>Предложено новое время по Минску: {new Date(sessionChange.replacement).toLocaleString("ru-RU", {
                    timeZone: "Europe/Minsk", dateStyle: "long", timeStyle: "short",
                  })}. При согласии изменятся запись и привязанный к ней план.</p>
                  <input type="hidden" name="bookingId" value={booking.id} />
                  <input type="hidden" name="operationId" value={sessionChange.operationId} />
                  <div className="flex gap-2">
                    <button type="submit" name="choice" value="accept" disabled={sending} className={main}>Принять</button>
                    <button type="submit" name="choice" value="decline" disabled={sending} className={soft}>Отказаться</button>
                  </div>
                </form> : <p>Уточните у организатора дальнейшие действия.</p>}
              {response && <p role="status">{response}</p>}
            </div>}

            {isExpired ? (
              <p className="mt-3 text-[16px] text-[#5C544B]">Организатор не ответил</p>
            ) : null}
            {canWriteOrganizer ? <Link href={`/me/direct/start/${encodeURIComponent(booking.id)}`} className={`${main} mt-4`}>Написать организатору</Link> : null}
            {(isConfirmed || isExpired || (isPending && Boolean(booking.campShiftId))) && (phoneHref || routeHref || links.length) ? (
              <div className="mt-4 flex flex-col gap-2">
                {phoneHref || routeHref ? (
                  <div className="flex gap-2">
                    {phoneHref ? <a href={phoneHref} className={main}><PhoneIcon className="h-5 w-5" />Позвонить</a> : null}
                    {routeHref ? <a href={routeHref} target="_blank" rel="noopener noreferrer" className={phoneHref ? soft : main}>Маршрут</a> : null}
                  </div>
                ) : null}
                {links.length ? (
                  <div className="flex flex-wrap gap-2">
                    {links.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className={soft}>{link.label}</a>)}
                  </div>
                ) : null}
              </div>
            ) : null}

            {isCompleted && !hasFeedback ? (
              <div className="mt-4">
                <FeedbackWidget bookingId={booking.id} onSubmitted={(rating, comment) => setSent({ rating, comment })} />
              </div>
            ) : null}
            {isCompleted && hasFeedback && feedbackRating != null ? (
              <div className="mt-4 flex flex-col gap-1.5">
                <ReviewStars rating={feedbackRating} size="h-5 w-5" />
                {feedbackComment ? <p className="text-[15px] leading-snug text-[#5C544B]">{feedbackComment}</p> : null}
              </div>
            ) : null}
            {booking.offerReview ? (
              <PublicVisitReview
                endpoint={`/api/bookings/${encodeURIComponent(booking.id)}/public-review`}
                heading="Оцените предложение"
                initialStatus={booking.offerReview.status ?? undefined}
                rejectionReason={booking.offerReview.rejectionReason}
              />
            ) : null}

            <div className="mt-3 flex flex-col gap-2">
              {chatHref ? <Link href={chatHref} className={soft}><ChatIcon className="h-5 w-5" />Чат с организатором</Link> : null}
              {publicHref ? <Link href={publicHref} className={soft}>Открыть страницу</Link> : null}
            </div>
            <p className="mt-4 text-center text-[13px] text-[#857B71]">
              {[`Заявка № ${booking.requestNumber}`, createdAtLabel(booking.createdAt)].filter(Boolean).join(" · ")}
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </article>
  );
}
