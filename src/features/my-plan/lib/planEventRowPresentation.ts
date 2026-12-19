import { formatVenueAddressForPublicDisplay as publicAddress } from "@/lib/event/formatVenueAddressForDisplay";
import { canEditExternalParticipation, externalParticipationLabel, externalParticipationKind } from "./externalParticipation";
import { formatHHMM } from "@/lib/formatters/date";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { resolvePlanCardLocation, formatPlanCardPrice } from "./planPagePresentation";
import { formatActivityAddressLine } from "./formatActivityAddress";
import { planCardCta } from "./planCardCta";
import type { PlanItemWithActivity } from "../types/event";

/** A saved intention is not a ticket or a booking. Never infer an external purchase. */
export function planEventRowPresentation(item: PlanItemWithActivity, now = new Date()) {
  const activity = item.activity;
  if (!activity || activity.type !== "EVENT") return null;
  const past = item.date < getLocalDateKey(now);
  const unavailable = item.eventPublic === false || item.status === "CANCELLED";
  const booking = item.booking;
  const activeBooking = booking?.status === "NEW" || booking?.status === "CONFIRMED" || booking?.status === "COMPLETED";
  const external = !unavailable && !activeBooking ? item.externalParticipation ?? null : null;
  const externalEditable = Boolean(external && canEditExternalParticipation(item.date, external.startsAt, now));
  const externalClosed = Boolean(external && !externalEditable);
  const needsSession = !item.startsAt && (item.eventSessionCount ?? 0) > 1;
  const time = formatHHMM(item.effectiveStartsAt ?? item.startsAt);
  const end = formatHHMM(item.endsAt);
  const timeLabel = needsSession
    ? time ? `План: ${time} · сеанс не выбран` : "Сеанс не выбран"
    : time ? `${time}${end ? `–${end}` : ""}` : "Время не указано";
  const { venueName, venueAddress } = resolvePlanCardLocation(activity);
  const address = formatActivityAddressLine(activity) ?? (publicAddress(venueAddress) || null);
  const schedule = activity.scheduleJson as { participationMode?: string; prebookMethod?: string; prebookPhone?: string } | null | undefined;
  const mode = schedule?.participationMode;
  // A null server projection means there is no unique live occurrence.
  const externalUnavailable = !past && !unavailable && !activeBooking &&
    item.externalParticipation === null && externalParticipationKind(schedule) !== null && !needsSession;
  const cta = planCardCta({
    cta: item.eventCta,
    bookingStatus: booking?.status,
    unavailable,
    itemStatus: item.status,
    date: item.date,
    todayKey: getLocalDateKey(now),
  });
  const phone = mode === "prebook" && schedule?.prebookMethod === "phone" && typeof schedule.prebookPhone === "string"
    ? schedule.prebookPhone.replace(/[^\d+]/g, "") : "";
  const canAct = !needsSession && !externalUnavailable && !externalClosed && !past && !unavailable && !activeBooking;
  const phoneHref = canAct && /^\+?\d{5,15}$/.test(phone) ? 'tel:' + phone : null;
  const requiresRegistration = external?.kind === "registration" || mode === "prebook" ||
    mode === "request" || mode === "simple-booking" || mode === "time-slots";
  const registrationUnavailable = canAct && requiresRegistration && !booking && !external?.confirmed && !cta && !phoneHref;
  let status: string | null = null;
  if (unavailable) {
    status = "Событие недоступно";
  } else if (booking) {
    status = booking.sessionUnavailable ? booking.label
      : booking.status === "NEW" ? "Заявка отправлена · ждём подтверждения"
      : booking.status === "CONFIRMED" ? "Запись подтверждена" : booking.label;
    if (!booking.isMine) status += ` · ${booking.bookedByName ?? "другой взрослый"}`;
  } else if (registrationUnavailable) {
    status = "Запись недоступна";
  } else if (external) {
    status = externalParticipationLabel(external, externalEditable);
  } else if (!past) {
    if (externalUnavailable) status = "Сеанс недоступен";
    else if (mode === "external-link") status = "Нужно купить билет";
    else if (cta?.kind === "booking") status = "Нужно записаться";
    else if (mode === "prebook" || mode === "request" || mode === "simple-booking" || mode === "time-slots") status = "Нужно записаться";
    else if (mode === "walk-in" && !activity.bookingEnabled) status = "Предварительная запись не нужна";
    else status = "Условия участия нужно уточнить";
  }
  return {
    timeLabel, venueName, address, price: formatPlanCardPrice(activity), status,
    confirmed: !unavailable && !booking?.sessionUnavailable && (booking?.status === "CONFIRMED" || external?.confirmed === true),
    external, externalEditable, registrationUnavailable,
    unavailable,
    needsSession: needsSession && !past && !unavailable && !activeBooking,
    cta: needsSession || externalUnavailable || externalClosed ? null : cta,
    phone: phoneHref,
  };
}
