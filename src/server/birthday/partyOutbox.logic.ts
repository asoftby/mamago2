import { createHash } from "node:crypto";
import type { PartyRequestStage } from "@prisma/client";

export type PartyOutboxEventType = "PARTY_REQUEST_SENT" | "PARTY_QUOTE_SENT" | "PARTY_REQUEST_DECLINED" | "PARTY_REQUEST_EXPIRED" | "PARTY_QUOTE_CLOSED" | "PARTY_QUOTE_ACCEPTED" | "PARTY_BOOKING_CONFIRMED" | "PARTY_QUOTE_EXPIRED" | "PARTY_QUOTE_EXPIRED_BUSINESS" | "PARTY_REQUEST_CANCELLED" | "PARTY_PREPAID_MARKED" | "PARTY_CANCEL_REQUESTED" | "PARTY_BUSINESS_CANCELLED" | "PARTY_REMINDER_48H" | "PARTY_REMINDER_3H";

export function partyNotificationId(outboxId: string, recipientId: string): string {
  return "party-" + createHash("sha256").update(outboxId + ":" + recipientId).digest("hex").slice(0, 32);
}

export function partyOutboxBackoff(attempt: number): number {
  return Math.min(60, 2 ** Math.min(6, Math.max(0, attempt))) * 60_000;
}

export function isPartyOutboxEventType(value: string): value is PartyOutboxEventType {
  return value === "PARTY_REQUEST_SENT" ||
    value === "PARTY_QUOTE_SENT" ||
    value === "PARTY_REQUEST_DECLINED" ||
    value === "PARTY_REQUEST_EXPIRED" || value === "PARTY_QUOTE_CLOSED" ||
    value === "PARTY_QUOTE_ACCEPTED" || value === "PARTY_BOOKING_CONFIRMED" ||
    value === "PARTY_QUOTE_EXPIRED" || value === "PARTY_QUOTE_EXPIRED_BUSINESS" ||
    value === "PARTY_REQUEST_CANCELLED" || value === "PARTY_PREPAID_MARKED" || value === "PARTY_CANCEL_REQUESTED" ||
    value === "PARTY_BUSINESS_CANCELLED" || value === "PARTY_REMINDER_48H" || value === "PARTY_REMINDER_3H";
}

/** Events addressed to the business members (OWNER/MANAGER); all others go to the parent. */
export function isBusinessPartyEvent(type: PartyOutboxEventType): boolean {
  return type === "PARTY_REQUEST_SENT" || type === "PARTY_QUOTE_ACCEPTED" ||
    type === "PARTY_QUOTE_EXPIRED_BUSINESS" || type === "PARTY_REQUEST_CANCELLED" ||
    type === "PARTY_CANCEL_REQUESTED";
}

export function partyOutboxCopy(params: {
  type: PartyOutboxEventType;
  offerTitle: string;
  dateLabel: string;
  packageChange?: boolean;
  /** PARTY_REQUEST_CANCELLED raised because the parent declined this quote, not the party. */
  quoteRejected?: boolean;
  /** PARTY_BUSINESS_CANCELLED: the reason typed by the business. */
  reason?: string;
  wasPrepaid?: boolean;
}) {
  switch (params.type) {
    case "PARTY_REQUEST_SENT":
      return {
        type: "BOOKING_CREATED" as const,
        audience: "BUSINESS" as const,
        title: params.packageChange ? "Запрос на изменение пакета" : "Новая заявка на праздник",
        body: (params.packageChange ? "Родитель запросил изменение пакета «" : "Новая заявка на «") + params.offerTitle + "» на " + params.dateLabel +
          ". Ответьте в разделе «Праздники».",
        actionUrl: "/business/bookings?tab=action&kind=party",
      };
    case "PARTY_BOOKING_CONFIRMED":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Праздничная услуга подтверждена",
        body: "Исполнитель подтвердил услугу «" + params.offerTitle +
          "» на " + params.dateLabel + ". Посмотреть детали можно в празднике.",
        actionUrl: "/me/birthdays",
      };
    case "PARTY_QUOTE_ACCEPTED":
      return {
        type: "SYSTEM" as const,
        audience: "BUSINESS" as const,
        title: "Клиент принял предложение",
        body: "Предложение по услуге «" + params.offerTitle +
          "» принято клиентом. Требуется проверить доступность и подтвердить заявку.",
        actionUrl: "/business/bookings?tab=action&kind=party",
      };
    case "PARTY_QUOTE_SENT":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Исполнитель ответил на заявку",
        body: "По услуге «" + params.offerTitle + "» поступило предложение. " +
          "Стоимость и условия нужно проверить и принять. Бронирование ещё не подтверждено.",
        actionUrl: "/me/birthdays",
      };
    case "PARTY_REQUEST_EXPIRED":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Исполнитель не ответил вовремя",
        body: "По услуге «" + params.offerTitle + "» истёк срок ответа. " +
          "Можно будет выбрать другого исполнителя. Бронирование не создано.",
        actionUrl: "/me/birthdays",
      };
    case "PARTY_QUOTE_CLOSED":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Предложение по празднику закрыто",
        body: "Исполнитель закрыл предложение по услуге «" + params.offerTitle +
          "». Можно выбрать другое предложение. Бронирование не подтверждено.",
        actionUrl: "/me/birthdays",
      };
    case "PARTY_QUOTE_EXPIRED":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Срок предложения истёк",
        body: "Предложение по услуге «" + params.offerTitle + "» не было принято вовремя и закрыто. " +
          "Можно выбрать другого исполнителя. Бронирование не создано.",
        actionUrl: "/me/birthdays",
      };
    case "PARTY_REQUEST_CANCELLED":
      if (params.quoteRejected) {
        return {
          type: "SYSTEM" as const,
          audience: "BUSINESS" as const,
          title: "Клиент отклонил предложение",
          body: "Клиент отклонил ваше предложение по услуге «" + params.offerTitle + "» на " +
            params.dateLabel + ". Заявка закрыта, время не занято.",
          actionUrl: "/business/bookings?tab=archive&kind=party",
        };
      }
      return {
        type: "SYSTEM" as const,
        audience: "BUSINESS" as const,
        title: "Клиент отменил праздник",
        body: "Заявка на услугу «" + params.offerTitle + "» на " + params.dateLabel +
          " отменена клиентом до подтверждения. Отвечать на неё не нужно.",
        actionUrl: "/business/bookings?tab=archive&kind=party",
      };
    case "PARTY_CANCEL_REQUESTED":
      return {
        type: "SYSTEM" as const,
        audience: "BUSINESS" as const,
        title: "Клиент просит отменить услугу",
        body: "Клиент просит отменить подтверждённую услугу «" + params.offerTitle + "» на " +
          params.dateLabel + ". Бронь пока действует. Свяжитесь с клиентом и договоритесь по вашим условиям отмены.",
        actionUrl: "/business/bookings?tab=upcoming&kind=party",
      };
    case "PARTY_QUOTE_EXPIRED_BUSINESS":
      return {
        type: "SYSTEM" as const,
        audience: "BUSINESS" as const,
        title: "Предложение закрыто по сроку",
        body: "Клиент не принял предложение по услуге «" + params.offerTitle + "» на " +
          params.dateLabel + " до окончания срока. Заявка закрыта, время не занято.",
        actionUrl: "/business/bookings?tab=archive&kind=party",
      };
    case "PARTY_PREPAID_MARKED":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Исполнитель получил предоплату",
        body: "Исполнитель отметил предоплату за услугу «" + params.offerTitle + "» на " +
          params.dateLabel + ". Бронь закреплена.",
        actionUrl: "/me/birthdays",
      };
    case "PARTY_BUSINESS_CANCELLED":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Исполнитель отменил бронь",
        body: "Подтверждённая услуга «" + params.offerTitle + "» на " + params.dateLabel +
          " отменена исполнителем" + (params.reason ? ". Причина: " + params.reason.replace(/[.\s]+$/, "") : "") +
          ". Выберите другого исполнителя в празднике." +
          (params.wasPrepaid ? " О возврате предоплаты договоритесь с исполнителем." : ""),
        actionUrl: "/me/birthdays",
      };
    case "PARTY_REMINDER_48H":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Скоро праздник",
        body: "Напоминаем: «" + params.offerTitle + "» " + params.dateLabel +
          ". Проверьте план праздника и контакты исполнителей.",
        actionUrl: "/me/birthdays",
      };
    case "PARTY_REMINDER_3H":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Праздник уже сегодня",
        body: "Сегодня «" + params.offerTitle + "». План и контакты исполнителей есть на странице праздника.",
        actionUrl: "/me/birthdays",
      };
    case "PARTY_REQUEST_DECLINED":
      return {
        type: "SYSTEM" as const,
        audience: "USER" as const,
        title: "Исполнитель не сможет выполнить заявку",
        body: "По услуге «" + params.offerTitle + "» получен отказ. " +
          "Можно будет выбрать другого исполнителя. Бронирование не создано.",
        actionUrl: "/me/birthdays",
      };
  }
}

/**
 * Whether the event still describes the request it belongs to. Events that ask for an
 * action (or announce a state) are dropped once the request has moved on, so a late or
 * recovered worker never sends «Новая заявка» about a closed request (U-05). Facts about
 * a closed request (declined, expired, cancelled) stay true and are always delivered.
 */
export function isPartyOutboxEventCurrent(type: PartyOutboxEventType, state: {
  stage: PartyRequestStage | null;
  latestQuoteId: string | null;
  eventQuoteId: string | null;
}): boolean {
  const sameQuote = state.eventQuoteId === null || state.eventQuoteId === state.latestQuoteId;
  switch (type) {
    case "PARTY_REQUEST_SENT": return state.stage === "SENT";
    case "PARTY_QUOTE_SENT": return state.stage === "QUOTED" && sameQuote;
    case "PARTY_QUOTE_ACCEPTED": return state.stage === "AWAITING_RECONFIRM" && sameQuote;
    case "PARTY_BOOKING_CONFIRMED":
    case "PARTY_PREPAID_MARKED":
    case "PARTY_CANCEL_REQUESTED": return state.stage === "CONFIRMED";
    default: return true;
  }
}

/** IDs are contextual links only; each destination rechecks the current account's ACL. */
export function partyOutboxActionUrl(type: PartyOutboxEventType, requestId: string, orderId: string): string {
  if (!isBusinessPartyEvent(type)) return "/me/birthdays/" + encodeURIComponent(orderId);
  // A declined or cancelled request and an expired quote are closed: bookingBucket files them as ARCHIVE.
  // A cancellation request concerns a confirmed booking, which lives in «Предстоящие».
  const tab = type === "PARTY_REQUEST_CANCELLED" || type === "PARTY_QUOTE_EXPIRED_BUSINESS" ? "archive"
    : type === "PARTY_CANCEL_REQUESTED" ? "upcoming" : "action";
  return "/business/bookings?tab=" + tab + "&kind=party&request=" + encodeURIComponent(requestId);
}

/** «5 декабря 2026» for notification texts; the party date is stored as a UTC calendar date. */
export function partyDateLabel(date: Date | null | undefined): string {
  if (!date || !Number.isFinite(date.getTime())) return "указанную дату";
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .replace(/\s*г\.$/, "");
}
