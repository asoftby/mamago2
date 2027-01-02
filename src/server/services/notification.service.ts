/**
 * Notification Service
 *
 * Single entry point for all in-app notifications + delivery dispatch.
 * Server-only — do not import in client components.
 *
 * Flow:
 *   createNotification(params) → saves Notification → dispatchDelivery(notification, user)
 *
 * All notify*() helpers are thin wrappers that resolve the owner userId
 * and call createNotification(). Route handlers should call these helpers,
 * not createNotification() directly.
 */

import prisma from "@/lib/prisma";
import { USER_NOTIFICATION_MATRIX_DEFINITIONS } from "@/lib/notifications/userNotificationPresentation";
import {
  canArchiveNotification,
  enrichNotificationsWithLifecycle,
  getUserActionResolutionState,
  NotificationArchiveBlockedError,
} from "@/server/notifications/notification-lifecycle";
import { getTelegramLinkStatus } from "@/server/services/telegramLink.service";
import { planScopeFor } from "@/server/family/familyAccess";
import {
  DirectActorType,
  Prisma,
  type Notification as NotificationModel,
  type NotificationActionMode,
  type NotificationEntityType,
  NotificationType,
} from "@prisma/client";
import {
  NOTIFICATION_TYPES_BUSINESS,
  NOTIFICATION_TYPES_USER,
} from "@/lib/notifications/streamFilters";
import {
  WELCOME_NOTIFICATION_BODY,
  WELCOME_NOTIFICATION_TITLE,
} from "@/lib/notifications/welcomeNotification";
import { resolveNotificationAudience } from "@/lib/notifications/audience";
import { dispatchDelivery } from "./notificationDelivery.service";
import { validateNotificationRegistry } from "@/lib/notifications/notificationRegistry";
import { checkNotificationDedup } from "./notificationDedup.service";
import { formatDirectThreadNumber } from "@/lib/direct/threadNumber";
import { adminPath } from "@/lib/routing/surface";
import { complaintReasonLabel } from "@/server/services/direct/directComplaintLabels";
import {
  resolveNotificationAction,
  resolveNotificationActionDefaults,
  resolveNotificationPageUrl,
} from "@/server/notifications/notification-action-resolver";

// ─── Dev Validation ───────────────────────────────────────────────────────────

// Run registry validation in development
if (process.env.NODE_ENV === "development") {
  // Get all NotificationType enum values from Prisma
  const prismaTypes = Object.values(NotificationType);
  validateNotificationRegistry(prismaTypes);
}

// ─── Dev Validation ───────────────────────────────────────────────────────────

// Run registry validation in development
if (process.env.NODE_ENV === "development") {
  // Get all NotificationType enum values from Prisma
  const prismaTypes = Object.values(NotificationType);
  validateNotificationRegistry(prismaTypes);
}

export type NotificationStreamFilter = "user" | "business";

/**
 * Determine which notification surfaces (audiences) are accessible to a user.
 * This is the canonical source for "what notifications should this user see".
 */
export function getAccessibleSurfacesForUser(user: {
  id: string;
  role: string;
  business?: { id: string } | null;
}): Array<"USER" | "BUSINESS" | "ADMIN"> {
  const surfaces: Array<"USER" | "BUSINESS" | "ADMIN"> = ["USER"];
  
  if (user.business) {
    surfaces.push("BUSINESS");
  } else if (user.role === "BUSINESS_OWNER") {
    surfaces.push("BUSINESS");
  }

  if (user.role === "ADMIN" || user.role === "MODERATOR") {
    surfaces.push("ADMIN");
  }
  
  return surfaces;
}

/**
 * Direct (messages) notices are not in NOTIFICATION_REGISTRY, so the registry-derived
 * NOTIFICATION_TYPES_BUSINESS never contained them and the business bell silently
 * dropped them (rows existed, the feed and unread count were empty). They belong to
 * the business feed when — and only when — they are addressed to the BUSINESS audience,
 * so a personal (USER) Direct notice of a business owner never leaks into the cabinet.
 */
const DIRECT_BUSINESS_FEED_TYPES: NotificationType[] = [
  "DIRECT_THREAD_CREATED",
  "DIRECT_NEW_MESSAGE",
  "DIRECT_COMPLAINT_RESOLVED",
];

function mergeStreamFilter(
  base: Prisma.NotificationWhereInput,
  stream?: NotificationStreamFilter,
): Prisma.NotificationWhereInput {
  if (stream === "user") return { ...base, type: { in: NOTIFICATION_TYPES_USER } };
  if (stream === "business") {
    return {
      ...base,
      OR: [
        { type: { in: NOTIFICATION_TYPES_BUSINESS } },
        { type: { in: DIRECT_BUSINESS_FEED_TYPES }, audience: "BUSINESS" },
      ],
    };
  }
  return base;
}

/**
 * Hide WELCOME notification from the feed when Telegram is already connected.
 * The DB record is preserved — only the feed query excludes it.
 * WELCOME is a legacy onboarding type; it is not part of the active USER settings model.
 */
/**
 * Types that exist only to drive external channels (e-mail/Telegram). Their in-app
 * twin is already in the feed (every Direct message is a DIRECT_NEW_MESSAGE row), so
 * showing them too would double each entry in the bell and in the unread count.
 */
const EXTERNAL_ONLY_NOTIFICATION_TYPES: NotificationType[] = ["DIRECT_CLIENT_WAITING"];

function mergeHideExternalOnlyTypes(base: Prisma.NotificationWhereInput): Prisma.NotificationWhereInput {
  return { AND: [
    base,
    { NOT: { type: { in: EXTERNAL_ONLY_NOTIFICATION_TYPES } } },
    // Канал «Сайт» выключен: уведомление остаётся в базе для других каналов,
    // но не показывается в колокольчике. Только типы, у которых есть этот переключатель.
    { OR: [
      { type: { notIn: USER_NOTIFICATION_MATRIX_DEFINITIONS.map((row) => row.notificationType) } },
      { deliveries: { none: { channel: "IN_APP", status: "SKIPPED" } } },
    ] },
    // Assistant recommendations remain on the dashboard; a Telegram-only
    // notification must not create an unread item in the cabinet.
    { OR: [
      { type: { not: "BUSINESS_CONTENT_ASSISTANT" } },
      { type: "BUSINESS_CONTENT_ASSISTANT",
        metadata: { path: ["assistantInAppEnabled"], equals: true },
        deliveries: { none: { channel: "IN_APP", status: "SKIPPED" } },
      },
    ] },
  ] };
}

function mergeHideWelcomeWhenTelegramConnected(
  base: Prisma.NotificationWhereInput,
  telegramConnected?: boolean,
): Prisma.NotificationWhereInput {
  if (telegramConnected !== true) return base;
  return {
    AND: [base, { NOT: { type: "WELCOME" } }],
  };
}

/**
 * Filter notifications by accessible surfaces (audiences).
 * This replaces stream-based filtering with audience-based filtering.
 */
function mergeAccessibleSurfacesFilter(
  base: Prisma.NotificationWhereInput,
  accessibleSurfaces: Array<"USER" | "BUSINESS" | "ADMIN">,
): Prisma.NotificationWhereInput {
  if (accessibleSurfaces.length === 0) {
    return { ...base, audience: { in: [] } };
  }
  return { ...base, audience: { in: accessibleSurfaces } };
}

interface CreateNotificationParams {
  userId: string;
  type: NotificationType;
  audience?: "USER" | "BUSINESS" | "ADMIN";
  title: string;
  body: string;
  ctaLabel?: string | null;
  ctaAction?: string | null;
  isPinned?: boolean;
  entityType?: NotificationEntityType;
  entityId?: string;
  actionMode?: NotificationActionMode;
  actionUrl?: string | null;
  modalTitle?: string | null;
  modalBody?: string | null;
  metadata?: Prisma.InputJsonValue | null;
  expiresAt?: Date | null;
  /** For action-required events, finish Telegram/in-app delivery attempts before acknowledging. */
  waitForDelivery?: boolean;
}

type OnboardingNotificationKind = "VERIFY_EMAIL" | "VERIFY_PHONE" | "CONNECT_TELEGRAM";

const ONBOARDING_NOTIFICATION_CONFIG: Record<
  OnboardingNotificationKind,
  {
    entityId: string;
    title: string;
    body: string;
    ctaLabel: string;
    actionUrl: string;
    metadata: { kind: OnboardingNotificationKind };
  }
> = {
  VERIFY_EMAIL: {
    entityId: "VERIFY_EMAIL",
    title: "Подтвердите email",
    body: "Подтвердите почту, чтобы сохранить доступ к аккаунту и получать важные уведомления.",
    ctaLabel: "Подтвердить",
    actionUrl: "/me/settings/account",
    metadata: { kind: "VERIFY_EMAIL" },
  },
  VERIFY_PHONE: {
    entityId: "VERIFY_PHONE",
    title: "Подтвердите телефон",
    body: "Подтвердите номер телефона, чтобы использовать важные действия и защищённые функции mamaGo.",
    ctaLabel: "Подтвердить",
    actionUrl: "/settings/security",
    metadata: { kind: "VERIFY_PHONE" },
  },
  CONNECT_TELEGRAM: {
    entityId: "CONNECT_TELEGRAM",
    title: "Подключите Telegram",
    body: "Получайте уведомления о заявках, планах и событиях прямо в Telegram.",
    ctaLabel: "Подключить",
    actionUrl: "/me/settings/notifications",
    metadata: { kind: "CONNECT_TELEGRAM" },
  },
};

/**
 * Core: create in-app notification record + dispatch delivery channels.
 * Never throws on delivery failure — delivery errors are recorded in NotificationDelivery.
 */
export async function createNotification(params: CreateNotificationParams) {
  const resolvedAction = resolveNotificationActionDefaults({
    type: params.type,
    title: params.title,
    body: params.body,
    actionMode: params.actionMode ?? null,
    actionUrl: params.actionUrl ?? params.ctaAction ?? resolveNotificationPageUrl({
      type: params.type,
      entityType: params.entityType,
      entityId: params.entityId,
      actionUrl: params.actionUrl ?? params.ctaAction ?? null,
    }),
    modalTitle: params.modalTitle ?? null,
    modalBody: params.modalBody ?? null,
  });

  const notification = await prisma.notification.create({
    data: {
      userId: params.userId,
      audience: params.audience ?? resolveNotificationAudience(params.type),
      type: params.type,
      title: params.title,
      body: params.body,
      ctaLabel: params.ctaLabel ?? null,
      ctaAction: params.ctaAction ?? resolvedAction.actionUrl,
      actionMode: resolvedAction.actionMode,
      actionUrl: resolvedAction.actionUrl,
      modalTitle: resolvedAction.modalTitle,
      modalBody: resolvedAction.modalBody,
      metadata: params.metadata ?? undefined,
      expiresAt: params.expiresAt ?? null,
      isPinned: params.isPinned ?? false,
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
    },
  });

  // Dispatch delivery async — fire and forget, never blocks the caller
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: { id: true, email: true, role: true },
  });
  if (user) {
    const attempt = dispatchDelivery(notification, user).catch((e) =>
      console.error("[notification] dispatchDelivery failed:", e),
    );
    if (params.waitForDelivery) await attempt;
  }

  return notification;
}

/**
 * Send a one-time welcome notification after registration.
 * Uses the legacy WELCOME type — this is an onboarding record, not a settings category.
 * Deduplication: only one WELCOME per user is ever created.
 */
export async function notifyWelcomeNewUser(userId: string) {
  const existing = await prisma.notification.findFirst({
    where: { userId, type: "WELCOME" },
    select: { id: true },
  });
  if (existing) return null;

  return createNotification({
    userId,
    type: "WELCOME",
    title: WELCOME_NOTIFICATION_TITLE,
    body: WELCOME_NOTIFICATION_BODY,
    isPinned: true,
  });
}

/**
 * Send notification after successful email verification.
 * Uses SYSTEM type — account security event.
 */
export async function notifyEmailVerified(userId: string) {
  return createNotification({
    userId,
    type: "SYSTEM",
    audience: "USER",
    title: "Ваша почта подтверждена",
    body: "Теперь вы можете получать важные уведомления и восстанавливать доступ к аккаунту.",
    isPinned: false,
  });
}

async function ensureOnboardingNotification(
  userId: string,
  kind: OnboardingNotificationKind,
) {
  const config = ONBOARDING_NOTIFICATION_CONFIG[kind];
  const existing = await prisma.notification.findFirst({
    where: {
      userId,
      audience: "USER",
      type: "SYSTEM",
      entityType: null,
      entityId: config.entityId,
      archivedAt: null,
    },
    select: { id: true },
  });

  if (existing) return existing;

  return createNotification({
    userId,
    audience: "USER",
    type: "SYSTEM",
    title: config.title,
    body: config.body,
    ctaLabel: config.ctaLabel,
    ctaAction: config.actionUrl,
    actionMode: "PAGE",
    actionUrl: config.actionUrl,
    isPinned: true,
    entityId: config.entityId,
    metadata: config.metadata,
  });
}

export async function ensureUserOnboardingNotifications(userId: string) {
  const [user, telegramStatus] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
      },
    }),
    getTelegramLinkStatus({ userId }),
  ]);

  if (!user) return null;

  const results = await Promise.all([
    user.emailVerifiedAt == null
      ? ensureOnboardingNotification(user.id, "VERIFY_EMAIL")
      : completeOnboardingNotification(user.id, "VERIFY_EMAIL"),
    // телефон запрашивается контекстно, не в онбординге
    // ensureOnboardingNotification(user.id, "VERIFY_PHONE"),
    telegramStatus.linked
      ? completeOnboardingNotification(user.id, "CONNECT_TELEGRAM")
      : ensureOnboardingNotification(user.id, "CONNECT_TELEGRAM"),
  ]);

  return results;
}

export async function completeOnboardingNotification(
  userId: string,
  kind: OnboardingNotificationKind,
) {
  const config = ONBOARDING_NOTIFICATION_CONFIG[kind];
  const now = new Date();

  return prisma.notification.updateMany({
    where: {
      userId,
      audience: "USER",
      type: "SYSTEM",
      entityType: null,
      entityId: config.entityId,
      archivedAt: null,
    },
    data: {
      readAt: now,
      seenAt: now,
      archivedAt: now,
    },
  });
}

/** Синхронизирует action-required onboarding-уведомления с фактическим состоянием аккаунта. */
export async function reconcileResolvedActionRequiredNotifications(userId: string) {
  const state = await getUserActionResolutionState(userId);

  await Promise.all([
    state.emailVerified
      ? completeOnboardingNotification(userId, "VERIFY_EMAIL")
      : Promise.resolve(),
    state.telegramLinked
      ? completeOnboardingNotification(userId, "CONNECT_TELEGRAM")
      : Promise.resolve(),
    state.phoneVerified
      ? completeOnboardingNotification(userId, "VERIFY_PHONE")
      : Promise.resolve(),
  ]);

  return state;
}

// ── PLACE ─────────────────────────────────────────────────────────────────────

export async function notifyPlaceApproved(placeId: string, placeName: string, ownerId: string) {
  const dedup = await checkNotificationDedup(ownerId, "PLACE_APPROVED", "PLACE", placeId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "PLACE_APPROVED",
    title: "Место опубликовано",
    body: `Ваше место «${placeName}» успешно прошло модерацию и теперь доступно пользователям mamaGo.`,
    entityType: "PLACE",
    entityId: placeId,
  });
}

type PlaceClaimResult = { userId: string; placeId: string; title: string };

export async function notifyPlaceClaimApproved({ userId, placeId, title }: PlaceClaimResult) {
  return createNotification({
    userId, type: "PLACE_APPROVED", title: "Место передано вам",
    body: `Теперь вы управляете страницей «${title}»: обновите фото, цены и часы работы.`,
    entityType: "PLACE", entityId: placeId, ctaAction: "/business/publications/places",
  });
}

export async function notifyPlaceClaimRejected({ userId, placeId, title, note }: PlaceClaimResult & { note: string }) {
  return createNotification({
    userId, type: "PLACE_REJECTED", title: "Заявка на место отклонена",
    body: `Не смогли передать вам страницу «${title}». Причина: ${note}`,
    entityType: "PLACE", entityId: placeId, ctaAction: `/business/claim/${placeId}`,
  });
}

/** A business asks for an ownerless place: every administrator sees it in the bell. */
export async function notifyAdminsPlaceClaim({ claimId, title }: { claimId: string; title: string }) {
  const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
  for (const admin of admins) {
    await notifyAdminModerationItemCreated({
      userId: admin.id, itemId: claimId, notificationTitle: "Заявка на место", itemTitle: `Владелец просит доступ к странице «${title}»`,
      actionUrl: "/admin/moderation/claims",
    });
  }
}

export async function notifyPlaceNeedsChanges(
  placeId: string,
  placeName: string,
  ownerId: string,
  moderatorComment: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "PLACE_NEEDS_CHANGES", "PLACE", placeId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "PLACE_NEEDS_CHANGES",
    title: "Требуются правки",
    body: `Ваше место «${placeName}» требует доработки. ${moderatorComment}`,
    entityType: "PLACE",
    entityId: placeId,
  });
}

/**
 * Editorial improvement request for an already-published place.
 * A new request is a new event, even if the same place had a past resolved request.
 */
export async function notifyPlaceImprovementRequested(params: {
  placeId: string;
  placeName: string;
  requestId: string;
  ownerUserId: string;
  requestTitle: string;
  requestDescription: string;
}) {
  const summary = params.requestDescription.trim().slice(0, 500);
  const suffix = params.requestDescription.trim().length > 500 ? "…" : "";
  return createNotification({
    userId: params.ownerUserId,
    type: "PLACE_IMPROVEMENT_REQUESTED",
    audience: "BUSINESS",
    title: "Редакция оставила замечание к месту",
    body: `Место «${params.placeName}»: ${params.requestTitle}. ${summary}${suffix}`,
    entityType: "PLACE",
    entityId: params.placeId,
    ctaLabel: "Посмотреть замечание",
    ctaAction: `/editor/place/${params.placeId}/edit#improvement-requests`,
    actionMode: "PAGE",
    metadata: { improvementRequestId: params.requestId },
    waitForDelivery: true,
  });
}

export async function notifyPlaceRejected(
  placeId: string,
  placeName: string,
  ownerId: string,
  moderatorComment: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "PLACE_REJECTED", "PLACE", placeId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "PLACE_REJECTED",
    title: "Место отклонено",
    body: `Ваше место «${placeName}» было отклонено. ${moderatorComment}`,
    entityType: "PLACE",
    entityId: placeId,
  });
}

export async function notifyPlaceUpdateApproved(placeId: string, placeName: string, ownerId: string) {
  const dedup = await checkNotificationDedup(ownerId, "PLACE_UPDATE_APPROVED", "PLACE", placeId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "PLACE_UPDATE_APPROVED",
    title: "Изменения опубликованы",
    body: `Изменения для места «${placeName}» успешно прошли модерацию и опубликованы.`,
    entityType: "PLACE",
    entityId: placeId,
  });
}

export async function notifyPlaceUpdateNeedsRevision(
  placeId: string,
  placeName: string,
  ownerId: string,
  moderatorComment: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "PLACE_UPDATE_NEEDS_REVISION", "PLACE", placeId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "PLACE_UPDATE_NEEDS_REVISION",
    title: "Требуются правки",
    body: `Изменения для места «${placeName}» требуют правок. ${moderatorComment}`,
    entityType: "PLACE",
    entityId: placeId,
  });
}

export async function notifyPlaceUpdateRejected(
  placeId: string,
  placeName: string,
  ownerId: string,
  moderatorComment: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "PLACE_UPDATE_REJECTED", "PLACE", placeId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "PLACE_UPDATE_REJECTED",
    title: "Изменения отклонены",
    body: `Изменения для места «${placeName}» были отклонены. ${moderatorComment}`,
    entityType: "PLACE",
    entityId: placeId,
  });
}

// ── ACTIVITY ──────────────────────────────────────────────────────────────────

export async function notifyActivityApproved(activityId: string, activityName: string, ownerId: string) {
  const dedup = await checkNotificationDedup(ownerId, "ACTIVITY_APPROVED", "ACTIVITY", activityId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "ACTIVITY_APPROVED",
    title: "Событие опубликовано",
    body: `Ваше событие «${activityName}» успешно прошло модерацию и теперь доступно пользователям mamaGo.`,
    entityType: "ACTIVITY",
    entityId: activityId,
  });
}

export async function notifyActivityNeedsChanges(
  activityId: string,
  activityName: string,
  ownerId: string,
  moderatorComment: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "ACTIVITY_NEEDS_CHANGES", "ACTIVITY", activityId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "ACTIVITY_NEEDS_CHANGES",
    title: "Требуются правки",
    body: `Ваше событие «${activityName}» требует доработки. ${moderatorComment}`,
    entityType: "ACTIVITY",
    entityId: activityId,
  });
}

export async function notifyActivityRejected(
  activityId: string,
  activityName: string,
  ownerId: string,
  moderatorComment: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "ACTIVITY_REJECTED", "ACTIVITY", activityId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "ACTIVITY_REJECTED",
    title: "Событие отклонено",
    body: `Ваше событие «${activityName}» было отклонено. ${moderatorComment}`,
    entityType: "ACTIVITY",
    entityId: activityId,
  });
}

// ── OFFER ─────────────────────────────────────────────────────────────────────

export async function notifyOfferApproved(offerId: string, offerName: string, ownerId: string) {
  const dedup = await checkNotificationDedup(ownerId, "OFFER_APPROVED", "OFFER", offerId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "OFFER_APPROVED",
    title: "Предложение опубликовано",
    body: `Ваше предложение «${offerName}» успешно прошло модерацию и теперь доступно пользователям mamaGo.`,
    entityType: "OFFER",
    entityId: offerId,
  });
}

export async function notifyOfferNeedsChanges(
  offerId: string,
  offerName: string,
  ownerId: string,
  moderatorComment: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "OFFER_NEEDS_CHANGES", "OFFER", offerId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "OFFER_NEEDS_CHANGES",
    title: "Требуются правки",
    body: `Ваше предложение «${offerName}» требует доработки. ${moderatorComment}`,
    entityType: "OFFER",
    entityId: offerId,
  });
}

export async function notifyOfferRejected(
  offerId: string,
  offerName: string,
  ownerId: string,
  moderatorComment: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "OFFER_REJECTED", "OFFER", offerId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "OFFER_REJECTED",
    title: "Предложение отклонено",
    body: `Ваше предложение «${offerName}» было отклонено. ${moderatorComment}`,
    entityType: "OFFER",
    entityId: offerId,
  });
}

/** Правка опубликованного предложения одобрена модератором и применена. */
export async function notifyOfferRevisionApproved(offerId: string, offerName: string, ownerId: string) {
  return createNotification({
    userId: ownerId,
    type: "OFFER_APPROVED",
    title: "Правки опубликованы",
    body: `Изменения в предложении «${offerName}» прошли модерацию и уже видны пользователям mamaGo.`,
    entityType: "OFFER",
    entityId: offerId,
  });
}

/** Правка опубликованного предложения отклонена: живая версия осталась прежней. */
export async function notifyOfferRevisionRejected(
  offerId: string,
  offerName: string,
  ownerId: string,
  moderatorComment: string,
) {
  return createNotification({
    userId: ownerId,
    type: "OFFER_REJECTED",
    title: "Правки не приняты",
    body: `Изменения в предложении «${offerName}» не прошли модерацию, опубликованная версия осталась прежней. ${moderatorComment}`,
    entityType: "OFFER",
    entityId: offerId,
  });
}

// ── BUSINESS VERIFICATION ─────────────────────────────────────────────────────

/**
 * Окно дедупа для событий «подача заявки на верификацию»: защищает только от
 * даблклика по submit. Повторная подача после NEEDS_INFO/REJECTED должна
 * порождать новые уведомления, поэтому checkNotificationDedup (бессрочный
 * по entityId) здесь сознательно не используется.
 */
const VERIFICATION_SUBMIT_DEDUP_WINDOW_MS = 5 * 60 * 1000;

async function hasRecentNotification(
  userId: string,
  type: NotificationType,
  entityId: string,
): Promise<boolean> {
  const since = new Date(Date.now() - VERIFICATION_SUBMIT_DEDUP_WINDOW_MS);
  const existing = await prisma.notification.findFirst({
    where: { userId, type, entityId, createdAt: { gte: since } },
    select: { id: true },
  });
  return Boolean(existing);
}

/**
 * On-site/telegram уведомление всем админам о новой заявке на верификацию.
 */
export async function notifyAdminsBusinessApplicationCreated(params: {
  businessId: string;
  businessName: string;
  ownerEmail?: string | null;
}) {
  const admins = await prisma.user.findMany({
    where: { role: "ADMIN" },
    select: { id: true },
  });

  const created = [];
  for (const admin of admins) {
    if (await hasRecentNotification(admin.id, "BUSINESS_APPLICATION_CREATED", params.businessId)) {
      continue;
    }
    created.push(
      await createNotification({
        userId: admin.id,
        audience: "ADMIN",
        type: "BUSINESS_APPLICATION_CREATED",
        title: "Новая заявка на верификацию бизнеса",
        body: `«${params.businessName}»${params.ownerEmail ? ` · ${params.ownerEmail}` : ""} — заявка ожидает проверки.`,
        entityType: "BUSINESS",
        entityId: params.businessId,
      }),
    );
  }
  return created;
}

/**
 * Уведомление владельцу: заявка принята и отправлена на модерацию.
 */
export async function notifyBusinessVerificationSubmitted(
  businessId: string,
  businessName: string,
  ownerId: string,
) {
  if (await hasRecentNotification(ownerId, "BUSINESS_VERIFICATION_SUBMITTED", businessId)) {
    return null;
  }

  return createNotification({
    userId: ownerId,
    type: "BUSINESS_VERIFICATION_SUBMITTED",
    title: "Заявка принята",
    body: `Профиль «${businessName}» отправлен на модерацию. Мы сообщим о результате проверки.`,
    entityType: "BUSINESS",
    entityId: businessId,
  });
}

export async function notifyBusinessVerified(businessId: string, businessName: string, ownerId: string) {
  const dedup = await checkNotificationDedup(ownerId, "BUSINESS_VERIFIED", "BUSINESS", businessId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "BUSINESS_VERIFIED",
    title: "Верификация пройдена",
    body: `Ваш бизнес «${businessName}» успешно верифицирован. Теперь вы можете публиковать места и события.`,
    entityType: "BUSINESS",
    entityId: businessId,
  });
}

export async function notifyBusinessRejected(
  businessId: string,
  businessName: string,
  ownerId: string,
  note: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "BUSINESS_REJECTED", "BUSINESS", businessId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "BUSINESS_REJECTED",
    title: "Верификация отклонена",
    body: `Верификация бизнеса «${businessName}» отклонена. ${note}`,
    entityType: "BUSINESS",
    entityId: businessId,
  });
}

export async function notifyBusinessNeedsInfo(
  businessId: string,
  businessName: string,
  ownerId: string,
  note: string,
) {
  const dedup = await checkNotificationDedup(ownerId, "BUSINESS_NEEDS_INFO", "BUSINESS", businessId);
  if (dedup.isDuplicate) return null;

  return createNotification({
    userId: ownerId,
    type: "BUSINESS_NEEDS_INFO",
    title: "Требуется дополнительная информация",
    body: `Для верификации бизнеса «${businessName}» требуется дополнительная информация. ${note}`,
    entityType: "BUSINESS",
    entityId: businessId,
  });
}

// ── READ / QUERY ──────────────────────────────────────────────────────────────

export type UserNotificationsQueryOptions = {
  /** Если true — не отдаём WELCOME в списке (история в БД сохраняется). */
  telegramConnected?: boolean;
  /** Accessible surfaces (audiences) for the user */
  accessibleSurfaces?: Array<"USER" | "BUSINESS" | "ADMIN">;
};

const notificationListOrderBy = [
  { isPinned: "desc" as const },
  { createdAt: "desc" as const },
];

function buildNotificationBaseWhere(
  userId: string,
  stream?: NotificationStreamFilter,
  options?: UserNotificationsQueryOptions,
): Prisma.NotificationWhereInput {
  let where: Prisma.NotificationWhereInput;

  where = mergeStreamFilter({ userId }, stream);
  if (options?.accessibleSurfaces && options.accessibleSurfaces.length > 0) {
    where = mergeAccessibleSurfacesFilter(where, options.accessibleSurfaces);
  }

  return mergeHideExternalOnlyTypes(
    mergeHideWelcomeWhenTelegramConnected(where, options?.telegramConnected),
  );
}

/**
 * Единая лента: сначала непросмотренные (seenAt IS NULL), затем просмотренные;
 * внутри группы — закрепы выше, далее createdAt desc.
 * Фильтрует по accessible surfaces вместо stream.
 */
export async function getUnifiedNotificationFeed(
  userId: string,
  limit: number,
  offset: number,
  stream?: NotificationStreamFilter,
  options?: UserNotificationsQueryOptions,
): Promise<NotificationModel[]> {
  const where = {
    ...buildNotificationBaseWhere(userId, stream, options),
    archivedAt: null,
  } satisfies Prisma.NotificationWhereInput;

  return prisma.notification.findMany({
    where,
    orderBy: [
      { readAt: { sort: "asc", nulls: "first" } },
      { isPinned: "desc" },
      { createdAt: "desc" },
    ],
    take: limit,
    skip: offset,
  });
}

export async function countUnifiedNotifications(
  userId: string,
  stream?: NotificationStreamFilter,
  options?: UserNotificationsQueryOptions,
): Promise<number> {
  const where = {
    ...buildNotificationBaseWhere(userId, stream, options),
    archivedAt: null,
  } satisfies Prisma.NotificationWhereInput;

  return prisma.notification.count({ where });
}

/** Legacy helper: opening the panel may mark items as seen, but never as read. */
export async function markUnseenNotificationsAsSeen(
  userId: string,
  stream?: NotificationStreamFilter,
  options?: UserNotificationsQueryOptions,
) {
  const now = new Date();

  const where = {
    ...buildNotificationBaseWhere(userId, stream, options),
    archivedAt: null,
    seenAt: null,
  } satisfies Prisma.NotificationWhereInput;

  return prisma.notification.updateMany({
    where,
    data: { seenAt: now },
  });
}

export async function getUnreadNotifications(
  userId: string,
  stream?: NotificationStreamFilter,
  options?: UserNotificationsQueryOptions,
  take?: number,
) {
  const where = {
    ...buildNotificationBaseWhere(userId, stream, options),
    archivedAt: null,
    readAt: null,
  } satisfies Prisma.NotificationWhereInput;

  return prisma.notification.findMany({
    where,
    orderBy: notificationListOrderBy,
    ...(take != null ? { take } : {}),
  });
}

export async function getReadNotifications(
  userId: string,
  limit = 80,
  offset = 0,
  stream?: NotificationStreamFilter,
  options?: UserNotificationsQueryOptions,
) {
  const where = {
    ...buildNotificationBaseWhere(userId, stream, options),
    archivedAt: null,
    readAt: { not: null },
  } satisfies Prisma.NotificationWhereInput;

  return prisma.notification.findMany({
    where,
    orderBy: notificationListOrderBy,
    take: limit,
    skip: offset,
  });
}

/** @deprecated Используйте getUnifiedNotificationFeed */
export async function getUserNotifications(
  userId: string,
  limit = 50,
  offset = 0,
  stream?: NotificationStreamFilter,
  options?: UserNotificationsQueryOptions,
) {
  return getUnifiedNotificationFeed(userId, limit, offset, stream, options);
}

export async function markNotificationAsRead(notificationId: string, userId: string) {
  const now = new Date();
  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
    select: { id: true },
  });
  if (!existing) throw new Error("Notification not found");

  return prisma.notification.update({
    where: { id: existing.id },
    data: { readAt: now, seenAt: now },
  });
}

export async function markAllNotificationsAsRead(userId: string) {
  const now = new Date();
  return prisma.notification.updateMany({
    where: { userId, archivedAt: null, readAt: null },
    data: { readAt: now, seenAt: now },
  });
}

/**
 * Батч-пометка прочитанности (read-tracker: viewport ≥ 3с / клик по карточке).
 * Идемпотентна: трогает только записи владельца с readAt IS NULL.
 */
export async function markNotificationsRead(
  userId: string,
  ids: string[],
): Promise<{ updatedCount: number }> {
  if (ids.length === 0) return { updatedCount: 0 };
  const now = new Date();
  const result = await prisma.notification.updateMany({
    where: { id: { in: ids }, userId, readAt: null },
    data: { readAt: now, seenAt: now },
  });
  return { updatedCount: result.count };
}

/**
 * Батч-архивация по ids. Идемпотентна; уважает lifecycle:
 * unresolved action-required уведомления молча пропускаются
 * (та же семантика, что у archiveAllRead).
 */
export async function archiveNotificationsByIds(
  userId: string,
  ids: string[],
): Promise<{ updatedCount: number }> {
  if (ids.length === 0) return { updatedCount: 0 };
  await reconcileResolvedActionRequiredNotifications(userId);

  const state = await getUserActionResolutionState(userId);
  const candidates = await prisma.notification.findMany({
    where: { id: { in: ids }, userId, archivedAt: null },
    select: { id: true, type: true, entityId: true, metadata: true },
  });

  const archivableIds = candidates
    .filter((notification) => canArchiveNotification(notification, state))
    .map((notification) => notification.id);

  if (archivableIds.length === 0) return { updatedCount: 0 };

  const result = await prisma.notification.updateMany({
    where: { id: { in: archivableIds } },
    data: { archivedAt: new Date() },
  });
  return { updatedCount: result.count };
}

export type NotificationFeedTab = "inbox" | "unread" | "archive";

/**
 * Курсорная страница ленты для /notifications.
 * Стабильный порядок (createdAt desc, id desc) — без группировки
 * «непрочитанные первыми», иначе пометка read во время скролла
 * сдвигала бы строки и курсор давал бы дубли/пропуски.
 */
export async function getNotificationsPage(
  userId: string,
  params: {
    tab: NotificationFeedTab;
    cursor?: string | null;
    limit?: number;
    stream?: NotificationStreamFilter;
    options?: UserNotificationsQueryOptions;
  },
): Promise<{ items: NotificationModel[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(params.limit ?? 15, 1), 100);

  const where = {
    ...buildNotificationBaseWhere(userId, params.stream, params.options),
    ...(params.tab === "archive"
      ? { archivedAt: { not: null } }
      : params.tab === "unread"
        ? { archivedAt: null, readAt: null }
        : { archivedAt: null }),
  } satisfies Prisma.NotificationWhereInput;

  const rows = await prisma.notification.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}

export async function getUnreadCount(
  userId: string,
  stream?: NotificationStreamFilter,
  options?: UserNotificationsQueryOptions,
): Promise<number> {
  const where = {
    ...buildNotificationBaseWhere(userId, stream, options),
    archivedAt: null,
    readAt: null,
  } satisfies Prisma.NotificationWhereInput;

  return prisma.notification.count({ where });
}

export async function getUserInbox(
  userId: string,
  filters: {
    limit?: number;
    offset?: number;
    unreadOnly?: boolean;
    stream?: NotificationStreamFilter;
    options?: UserNotificationsQueryOptions;
  } = {},
) {
  const where = {
    ...buildNotificationBaseWhere(userId, filters.stream, filters.options),
    archivedAt: null,
    ...(filters.unreadOnly ? { readAt: null } : {}),
  } satisfies Prisma.NotificationWhereInput;

  return prisma.notification.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: filters.limit ?? 50,
    skip: filters.offset ?? 0,
  });
}

export async function getUserArchived(
  userId: string,
  filters: {
    limit?: number;
    offset?: number;
    stream?: NotificationStreamFilter;
    options?: UserNotificationsQueryOptions;
  } = {},
) {
  const where = {
    ...buildNotificationBaseWhere(userId, filters.stream, filters.options),
    archivedAt: { not: null },
  } satisfies Prisma.NotificationWhereInput;

  return prisma.notification.findMany({
    where,
    orderBy: [{ archivedAt: "desc" }, ...notificationListOrderBy],
    take: filters.limit ?? 50,
    skip: filters.offset ?? 0,
  });
}

export async function countUserArchived(
  userId: string,
  filters: {
    stream?: NotificationStreamFilter;
    options?: UserNotificationsQueryOptions;
  } = {},
) {
  const where = {
    ...buildNotificationBaseWhere(userId, filters.stream, filters.options),
    archivedAt: { not: null },
  } satisfies Prisma.NotificationWhereInput;

  return prisma.notification.count({ where });
}

export async function archiveNotification(userId: string, notificationId: string) {
  await reconcileResolvedActionRequiredNotifications(userId);

  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
  });
  if (!existing) throw new Error("Notification not found");

  const state = await getUserActionResolutionState(userId);
  if (!canArchiveNotification(existing, state)) {
    throw new NotificationArchiveBlockedError();
  }

  return prisma.notification.update({
    where: { id: existing.id },
    data: { archivedAt: new Date() },
  });
}

export async function archiveAllRead(userId: string) {
  await reconcileResolvedActionRequiredNotifications(userId);

  const state = await getUserActionResolutionState(userId);
  const candidates = await prisma.notification.findMany({
    where: {
      userId,
      archivedAt: null,
      readAt: { not: null },
    },
    select: {
      id: true,
      type: true,
      entityId: true,
      metadata: true,
    },
  });

  const archivableIds = candidates
    .filter((notification) => canArchiveNotification(notification, state))
    .map((notification) => notification.id);

  if (archivableIds.length === 0) {
    return { count: 0 };
  }

  const result = await prisma.notification.updateMany({
    where: { id: { in: archivableIds } },
    data: { archivedAt: new Date() },
  });

  return { count: result.count };
}

export async function restoreNotification(userId: string, notificationId: string) {
  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
    select: { id: true },
  });
  if (!existing) throw new Error("Notification not found");

  return prisma.notification.update({
    where: { id: existing.id },
    data: { archivedAt: null },
  });
}

export async function resolveNotificationActionById(
  userId: string,
  notificationId: string,
) {
  const notification = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
  });

  if (!notification) {
    throw new Error("Notification not found");
  }

  const action = resolveNotificationAction(notification);
  // Both POST resolve-action and the external /n/:id resolver use this service.
  if (notification.entityType === "PLACE" && notification.entityId &&
      (notification.type === "PLACE_APPROVED" || notification.type === "PLACE_UPDATE_APPROVED")) {
    const place = await prisma.place.findUnique({
      where: { id: notification.entityId },
      select: { slug: true, city: { select: { slug: true } } },
    });
    action.actionUrl = resolveNotificationPageUrl({
      type: notification.type,
      entityType: notification.entityType,
      entityId: notification.entityId,
      actionUrl: notification.actionUrl,
      placeSlug: place?.slug,
      citySlug: place?.city?.slug,
    });
  }
  if (notification.entityType === "PLAN_ITEM" &&
      ["REMINDER", "PLAN_REMINDER", "UPCOMING_EVENT"].includes(notification.type)) {
    // Family reminders fan out to adults who did not create the item: resolve
    // it through the same plan ACL so focus and the current date are kept.
    const item = notification.entityId ? await prisma.planItem.findFirst({
      where: { AND: [{ id: notification.entityId }, await planScopeFor(userId)] },
      select: { date: true },
    }) : null;
    const oldDate = (notification.ctaAction ?? notification.actionUrl ?? "").match(/^\/me\/day\/(\d{4}-\d{2}-\d{2})$/)?.[1];
    const storedDate = (notification.ctaAction ?? notification.actionUrl ?? "").match(/^\/me\/plan\?date=(\d{4}-\d{2}-\d{2})(?:&|$)/)?.[1];
    const date = item?.date ?? oldDate ?? storedDate;
    action.actionMode = "PAGE";
    action.actionUrl = date
      ? `/me/plan?date=${encodeURIComponent(date)}${item && notification.entityId ? `&focus=${encodeURIComponent(notification.entityId)}` : ""}`
      : "/me/plan";
  } else if (notification.type === "PLAN_TOMORROW_DIGEST" && notification.entityId &&
      /^\d{4}-\d{2}-\d{2}$/.test(notification.entityId)) {
    action.actionMode = "PAGE";
    action.actionUrl = `/me/plan?date=${encodeURIComponent(notification.entityId)}`;
  }
  // Historical business Direct notifications were stored with a /me/direct
  // URL during Phase 3.2. Resolve them in the business cabinet without a
  // destructive data migration or accidentally rerouting personal messages.
  if (
    notification.audience === "BUSINESS" &&
    (notification.type === "DIRECT_NEW_MESSAGE" || notification.type === "DIRECT_THREAD_CREATED") &&
    action.actionUrl?.startsWith("/me/direct/")
  ) {
    action.actionUrl = action.actionUrl.replace(/^\/me\/direct\//, "/business/direct/");
  }

  // Historical records often have NONE despite a known destination.
  if (action.actionUrl && action.actionMode === "NONE") {
    action.actionMode = /^https?:\/\//i.test(action.actionUrl) ? "EXTERNAL_URL" : "PAGE";
  }

  if (notification.readAt == null) {
    await prisma.notification.updateMany({
      where: { id: notification.id, userId, readAt: null },
      data: {
        readAt: new Date(),
        seenAt: notification.seenAt ?? new Date(),
      },
    });
  }

  return {
    notificationId: notification.id,
    ...action,
  };
}

export async function getLatestActivePlanReminderNotification(
  userId: string,
  now = new Date(),
) {
  const activeSince = new Date(now.getTime() - 6 * 60 * 60 * 1000);

  return prisma.notification.findFirst({
    where: {
      userId,
      scenario: "PLAN_EVENT_2H_BEFORE",
      audience: "USER",
      entityType: "PLAN_ITEM",
      createdAt: { gte: activeSince },
    },
    orderBy: [{ readAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }],
    select: {
      id: true,
      title: true,
      body: true,
      ctaLabel: true,
      ctaAction: true,
      createdAt: true,
      readAt: true,
      scenario: true,
      entityType: true,
      entityId: true,
    },
  });
}

/** После подключения Telegram — скрыть WELCOME из UI и снять непрочитанность. */
export async function markWelcomeNotificationsRead(userId: string) {
  const now = new Date();
  return prisma.notification.updateMany({
    where: {
      userId,
      type: "WELCOME",
      readAt: null,
    },
    data: { readAt: now, seenAt: now },
  });
}

/** Проверить, просмотрено ли welcome (для Telegram banner). */
export async function getWelcomeIsRead(userId: string): Promise<boolean> {
  const welcome = await prisma.notification.findFirst({
    where: { userId, type: "WELCOME" },
    select: { readAt: true },
  });
  if (!welcome) return true;
  return welcome.readAt != null;
}

export async function deleteOldNotifications(daysOld = 90) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysOld);
  return prisma.notification.deleteMany({
    where: { archivedAt: { not: null, lt: cutoffDate } },
  });
}

export async function notifyAdminModerationItemCreated(params: {
  userId: string;
  itemTitle: string;
  itemId?: string;
  actionUrl?: string;
  notificationTitle?: string;
}) {
  return createNotification({
    userId: params.userId,
    audience: "ADMIN",
    type: "ADMIN_MODERATION_ITEM_CREATED",
    title: params.notificationTitle ?? "Новый объект на модерации",
    body: params.itemTitle,
    entityType: "MODERATION_ITEM",
    entityId: params.itemId ?? undefined,
    ctaAction: params.actionUrl ?? "/admin/moderation/queue",
  });
}

type AdminModerationPublicationType = "EVENT" | "OFFER" | "PLACE";

const ADMIN_MODERATION_PUBLICATION_LABELS: Record<
  AdminModerationPublicationType,
  string
> = {
  EVENT: "Событие",
  OFFER: "Предложение",
  PLACE: "Место",
};

/**
 * Уведомляет администраторов о ручной публикации бизнес-пользователя,
 * которая реально перешла в очередь модерации.
 *
 * Вызывается только из business submit/create routes. Импорт/парсинг намеренно
 * не подключены к этому helper и поэтому не создают операционный шум.
 */
export async function notifyAdminsPublicationSubmitted(params: {
  publicationType: AdminModerationPublicationType;
  publicationId: string;
  publicationTitle: string;
  submittedAt?: Date;
  /** Куда ведёт уведомление (по умолчанию — общая очередь модерации). */
  actionUrl?: string;
}) {
  const admins = await prisma.user.findMany({
    where: { role: "ADMIN" },
    select: { id: true },
  });

  if (admins.length === 0) return [];

  const submittedAt = params.submittedAt ?? new Date();
  const label = ADMIN_MODERATION_PUBLICATION_LABELS[params.publicationType];
  // MODERATION_ITEM is a submission, not the publication itself. Including
  // submittedAt keeps a legitimate resubmission deliverable in Telegram while
  // the route-level status transition prevents duplicate notifications for the
  // same already-PENDING item.
  const moderationItemId = [
    "business-publication",
    params.publicationType.toLowerCase(),
    params.publicationId,
    submittedAt.getTime(),
  ].join(":");

  return Promise.all(
    admins.map((admin) =>
      notifyAdminModerationItemCreated({
        userId: admin.id,
        itemId: moderationItemId,
        notificationTitle: "Новая публикация на модерации",
        itemTitle: `${label}: «${params.publicationTitle}»`,
        actionUrl: params.actionUrl ?? "/admin/moderation/queue",
      }),
    ),
  );
}

export async function notifyUserPlanReminder(params: {
  userId: string;
  title: string;
  body: string;
  entityId?: string | null;
}) {
  // Dedup: one reminder per plan item (exact dedup, no time window)
  const dedup = await checkNotificationDedup(
    params.userId,
    "REMINDER",
    "PLAN_ITEM",
    params.entityId,
  );
  if (dedup.isDuplicate) {
    console.warn("[notification] REMINDER deduplicated:", params.entityId);
    return null;
  }

  return createNotification({
    userId: params.userId,
    audience: "USER",
    type: "REMINDER",
    title: params.title,
    body: params.body,
    entityType: "PLAN_ITEM",
    entityId: params.entityId ?? undefined,
  });
}

// ── BOOKING ───────────────────────────────────────────────────────────────────

import { buildPrivateBusinessBookingNotification } from "./booking/businessBookingNotificationPrivacy";
import { renderNotification as renderNotificationTemplate } from "@/server/notifications/template-render.service";

export interface NotifyBookingCreatedParams {
  /** userId владельца бизнеса (получатель уведомления) */
  ownerUserId: string;
  bookingId: string;
  /** Event P0: persist delivery outcomes before acknowledging the public request. */
  waitForDelivery?: boolean;
  offerId?: string | null;
  offerTitle?: string | null;
  activityId?: string | null;
  activityTitle?: string | null;
  placeId?: string | null;
  placeTitle?: string | null;
  campShiftId?: string | null;
  campShiftTitle?: string | null;
  campShiftDateFrom?: string | null;
  campShiftDateTo?: string | null;
  customerName: string;
  childName?: string | null;
  childAge?: number | null;
}

/**
 * Уведомление бизнесу о новой заявке на запись.
 * Тело строится через buildBookingNotificationBody — без лагерь-специфичных assumptions.
 */
export async function notifyBookingCreated(params: NotifyBookingCreatedParams) {
  // Dedup: one notification per booking (exact dedup, no time window)
  const dedup = await checkNotificationDedup(
    params.ownerUserId,
    "BOOKING_CREATED",
    "BOOKING",
    params.bookingId,
    "BUSINESS",
  );
  if (dedup.isDuplicate) {
    console.warn("[notification] BOOKING_CREATED deduplicated:", params.bookingId);
    return null;
  }

  // Shared by in-app, email and Telegram: never persist or send customer
  // names, children's names or ages outside the authorized order detail.
  const { body, templatePayload } = buildPrivateBusinessBookingNotification(params);
  const bookingReference = await prisma.bookingRequest.findUnique({
    where: { id: params.bookingId },
    select: { requestNumber: true },
  });
  const requestNumber = bookingReference?.requestNumber ?? null;

  const rendered = await renderNotificationTemplate("BOOKING_CREATED", "IN_APP", templatePayload);

  return createNotification({
    userId: params.ownerUserId,
    audience: "BUSINESS",
    type: "BOOKING_CREATED",
    title: requestNumber ? `Новая заявка № ${requestNumber}` : (rendered?.subject ?? "Новая заявка"),
    body: rendered?.body ?? body,
    entityType: "BOOKING",
    entityId: params.bookingId,
    ctaLabel: "Открыть заявку",
    ctaAction: `/business/bookings?id=${encodeURIComponent(params.bookingId)}`,
    metadata: { templatePayload, ...(requestNumber !== null ? { requestNumber } : {}) },
    waitForDelivery: params.waitForDelivery ?? false,
  });
}

// ── USER BOOKING LIFECYCLE ────────────────────────────────────────────────────

export interface NotifyUserBookingParams {
  /** Bounded rejection explanation; never includes customer contact details. */
  rejectionReason?: string | null;
  /** userId владельца заявки (получатель уведомления) */
  userId: string;
  bookingId: string;
  /** Название активности/предложения/места (для тела уведомления) */
  publicationTitle?: string | null;
}

/**
 * Принятие новой клиентской заявки. Это НЕ подтверждение организатором:
 * на данном этапе BookingStatus.NEW.
 * Дубли по BookingRequest.id подавляются тем же механизмом, что и BUSINESS.
 */
export async function notifyUserBookingSubmitted(params: NotifyUserBookingParams) {
  const dedup = await checkNotificationDedup(
    params.userId,
    "BOOKING_SUBMITTED",
    "BOOKING",
    params.bookingId,
  );
  if (dedup.isDuplicate) return null;

  const title = params.publicationTitle?.trim() || "событие";
  const bookingReference = await prisma.bookingRequest.findUnique({
    where: { id: params.bookingId },
    select: { requestNumber: true },
  });
  const referenceLabel = bookingReference ? `№ ${bookingReference.requestNumber} ` : "";
  return createNotification({
    userId: params.userId,
    audience: "USER",
    type: "BOOKING_SUBMITTED",
    title: "Заявка получена",
    body: `Заявка ${referenceLabel}на «${title}» получена и ожидает подтверждения организатора.`,
    entityType: "BOOKING",
    entityId: params.bookingId,
    ctaLabel: "Мои записи",
    ctaAction: "/me/bookings",
    waitForDelivery: true,
  });
}

/**
 * Уведомление пользователю: бизнес подтвердил заявку.
 * Вызывается при переходе NEW → CONFIRMED.
 * Dedup: one per status change (no time window)
 */
export async function notifyUserBookingConfirmed(params: NotifyUserBookingParams) {
  // Check dedup
  const dedup = await checkNotificationDedup(
    params.userId,
    "BOOKING_CONFIRMED",
    "BOOKING",
    params.bookingId,
  );
  if (dedup.isDuplicate) {
    console.warn("[notification] BOOKING_CONFIRMED deduplicated:", params.bookingId);
    return null;
  }

  const title = params.publicationTitle ? `«${params.publicationTitle}»` : "Ваша заявка";
  return createNotification({
    userId: params.userId,
    audience: "USER",
    type: "BOOKING_CONFIRMED",
    title: "Заявка подтверждена",
    body: `${title} подтверждена. Ждём вас!`,
    entityType: "BOOKING",
    entityId: params.bookingId,
    ctaLabel: "Мои записи",
    ctaAction: "/me/bookings",
  });
}

/**
 * Уведомление пользователю: бизнес отклонил заявку.
 * Вызывается при переходе NEW|CONFIRMED → REJECTED.
 * Dedup: one per status change (no time window)
 */
export async function notifyUserBookingCancelled(params: NotifyUserBookingParams) {
  // Check dedup
  const dedup = await checkNotificationDedup(
    params.userId,
    "BOOKING_CANCELLED",
    "BOOKING",
    params.bookingId,
  );
  if (dedup.isDuplicate) {
    console.warn("[notification] BOOKING_CANCELLED deduplicated:", params.bookingId);
    return null;
  }

  const title = params.publicationTitle ? `«${params.publicationTitle}»` : "Ваша заявка";
  return createNotification({
    userId: params.userId,
    audience: "USER",
    type: "BOOKING_CANCELLED",
    title: "Заявка отклонена",
    body: `${title} была отклонена.${params.rejectionReason ? ` Причина: ${params.rejectionReason}` : ""} Вы можете подать новую заявку.`,
    entityType: "BOOKING",
    entityId: params.bookingId,
    ctaLabel: "Мои записи",
    ctaAction: "/me/bookings",
  });
}

/**
 * Уведомление пользователю: организатор не ответил в срок, заявка истекла.
 * Тип BOOKING_CANCELLED переиспользован (EXPIRED — терминальный статус, по
 * заявке уходит не более одного уведомления этого типа; dedup по заявке).
 */
export async function notifyUserBookingExpired(
  params: NotifyUserBookingParams & { organizerPhone?: string | null; organizerMessageUrl?: string | null },
) {
  const dedup = await checkNotificationDedup(
    params.userId,
    "BOOKING_CANCELLED",
    "BOOKING",
    params.bookingId,
  );
  if (dedup.isDuplicate) return null;

  const title = params.publicationTitle ? `«${params.publicationTitle}»` : "Ваша заявка";
  return createNotification({
    userId: params.userId,
    audience: "USER",
    type: "BOOKING_CANCELLED",
    title: "Заявка не подтверждена",
    body: [
      `Организатор не ответил вовремя, поэтому запись на ${title} не подтверждена и заявка отменена.`,
      ...(params.organizerPhone ? [`Связаться с организатором: ${params.organizerPhone}.`] : []),
      ...(params.organizerMessageUrl ? [`Написать: ${params.organizerMessageUrl}`] : []),
      "Вы можете записаться на другое время.",
    ].join(" "),
    entityType: "BOOKING",
    entityId: params.bookingId,
    ctaLabel: "Мои записи",
    ctaAction: "/me/bookings",
  });
}

/**
 * Уведомление пользователю: заявка завершена.
 * Вызывается при переходе CONFIRMED → COMPLETED.
 * Dedup: one per status change (no time window)
 */
export async function notifyUserBookingCompleted(params: NotifyUserBookingParams) {
  // Check dedup
  const dedup = await checkNotificationDedup(
    params.userId,
    "BOOKING_COMPLETED",
    "BOOKING",
    params.bookingId,
  );
  if (dedup.isDuplicate) {
    console.warn("[notification] BOOKING_COMPLETED deduplicated:", params.bookingId);
    return null;
  }

  const title = params.publicationTitle ? `«${params.publicationTitle}»` : "Ваша заявка";
  return createNotification({
    userId: params.userId,
    audience: "USER",
    type: "BOOKING_COMPLETED",
    title: "Заявка завершена",
    body: `${title} завершена. Спасибо, что выбрали нас!`,
    entityType: "BOOKING",
    entityId: params.bookingId,
    ctaLabel: "Мои записи",
    ctaAction: "/me/bookings",
  });
}

/**
 * Уведомление пользователю: запрос отзыва после завершения.
 * Вызывается после BOOKING_COMPLETED, если feedback flow доступен.
 * Dedup: one per booking completion (no time window)
 *
 * TODO: Когда появится страница /me/bookings/:id с формой отзыва,
 * обновить ctaAction на `/me/bookings/${params.bookingId}`.
 */
export async function notifyUserBookingFeedbackRequest(params: NotifyUserBookingParams) {
  // Check dedup
  const dedup = await checkNotificationDedup(
    params.userId,
    "BOOKING_FEEDBACK_REQUEST",
    "BOOKING",
    params.bookingId,
  );
  if (dedup.isDuplicate) {
    console.warn("[notification] BOOKING_FEEDBACK_REQUEST deduplicated:", params.bookingId);
    return null;
  }

  const title = params.publicationTitle ? `«${params.publicationTitle}»` : "посещение";
  return createNotification({
    userId: params.userId,
    audience: "USER",
    type: "BOOKING_FEEDBACK_REQUEST",
    title: "Как прошло?",
    body: `Поделитесь впечатлениями о ${title}. Ваш отзыв поможет другим родителям.`,
    entityType: "BOOKING",
    entityId: params.bookingId,
    ctaLabel: "Оставить отзыв",
    ctaAction: "/me/bookings",
  });
}

// ── DIRECT (Phase 1 — boundary only) ────────────────────────────────────────
//
// notifyDirectCreated() / notifyDirectMessage() exist as ready-to-call
// utilities but are NOT wired into createDirectThread()/createDirectMessage()
// yet (src/server/services/direct/*) — per Phase 1 scope, Direct ships its
// data layer first; notification wiring + the polling UI happen together in
// a later phase. Kept deliberately simple (plain createNotification call,
// no scenario-template pipeline) since Direct MVP is in-app-only, no
// email/Telegram delivery.

export interface NotifyDirectCreatedParams {
  /** userId владельца бизнеса — получатель (новый Direct-тред на его публикации) */
  ownerUserId: string;
  threadId: string;
  threadNumber: number;
  publicationTitle?: string | null;
}

/** Both external Direct pings use one transaction-scoped PostgreSQL claim. */
type DirectBusinessPingType = "DIRECT_THREAD_CREATED" | "DIRECT_CLIENT_WAITING";
async function claimDirectBusinessPing(input: { recipientUserId: string; threadId: string; type: DirectBusinessPingType; title: string; body: string }) {
  const href = `/business/direct/${input.threadId}`;
  const action = resolveNotificationActionDefaults({ type: input.type, title: input.title, body: input.body, actionUrl: href });
  const lockKey = `direct-waiting:${input.recipientUserId}:${input.threadId}`;
  const notification = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))::text AS lock_token`;
    const now = new Date();
    const where = { userId: input.recipientUserId, entityType: "DIRECT_THREAD" as const, entityId: input.threadId,
      type: { in: ["DIRECT_THREAD_CREATED", "DIRECT_CLIENT_WAITING"] as NotificationType[] } };
    if (input.type === "DIRECT_THREAD_CREATED") {
      // Late creation events must not duplicate a waiting ping that won the race.
      const existing = await tx.notification.findFirst({ where, select: { id: true } });
      if (existing) return null;
    } else {
      const lastPing = await tx.notification.findFirst({
        where: { ...where, createdAt: { gte: new Date(now.getTime() - DIRECT_WAITING_PING_WINDOW_MS) } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { createdAt: true },
      });
      if (lastPing) {
        const reply = await tx.directMessage.findFirst({ where: {
          threadId: input.threadId, senderType: { in: [DirectActorType.BUSINESS, DirectActorType.ADMIN] },
          createdAt: { gt: lastPing.createdAt },
        }, select: { id: true } });
        if (!reply) return null;
      }
    }
    // Prisma default now() would use transaction-start time, before lock acquisition.
    return tx.notification.create({ data: { createdAt: new Date(), userId: input.recipientUserId, audience: "BUSINESS",
      type: input.type, title: input.title, body: input.body, entityType: "DIRECT_THREAD", entityId: input.threadId,
      ctaLabel: "Открыть диалог", ctaAction: href, actionMode: action.actionMode, actionUrl: action.actionUrl,
      modalTitle: action.modalTitle, modalBody: action.modalBody,
    } });
  }, { timeout: 15_000 });
  if (!notification) return null;
  // Delivery only after commit: never send under the database lock.
  const user = await prisma.user.findUnique({ where: { id: input.recipientUserId }, select: { id: true, email: true, role: true } });
  if (user) void dispatchDelivery(notification, user).catch((e) => console.error("[notification] Direct ping delivery failed:", e));
  return notification;
}

/** Уведомление бизнесу: пользователь открыл новый Direct-тред по его публикации. */
export async function notifyDirectCreated(params: NotifyDirectCreatedParams) {
  return claimDirectBusinessPing({ recipientUserId: params.ownerUserId, threadId: params.threadId, type: "DIRECT_THREAD_CREATED",
    title: params.publicationTitle ? `Новое обращение: «${params.publicationTitle}»` : "Новое обращение",
    body: `Открыт диалог ${formatDirectThreadNumber(params.threadNumber)}. Ответьте, чтобы продолжить общение.`,
  });
}

export interface NotifyDirectMessageParams {
  /** userId получателя — другая сторона треда (не отправитель) */
  recipientUserId: string;
  /** Куда ведёт CTA: кабинет бизнеса или личный кабинет пользователя */
  recipientSurface: "USER" | "BUSINESS";
  threadId: string;
  threadNumber: number;
  /** Конкретное сообщение — dedup ключ (каждое сообщение пингует отдельно). */
  messageId: string;
  /**
   * Первое сообщение организатора по заявке клиента (тред открыт бизнесом):
   * другой заголовок/текст, тот же тип и тот же dedup-ключ по messageId.
   */
  organizerReplyToBooking?: boolean;
}

/** Уведомление о новом сообщении в Direct-треде (другой стороне). */
export async function notifyDirectMessage(params: NotifyDirectMessageParams) {
  const dedup = await checkNotificationDedup(
    params.recipientUserId,
    "DIRECT_NEW_MESSAGE",
    "DIRECT_THREAD",
    params.messageId,
  );
  if (dedup.isDuplicate) {
    return null;
  }

  return createNotification({
    userId: params.recipientUserId,
    audience: params.recipientSurface,
    type: "DIRECT_NEW_MESSAGE",
    title: params.organizerReplyToBooking
      ? `Организатор написал вам по заявке (${formatDirectThreadNumber(params.threadNumber)})`
      : `Новое сообщение в ${formatDirectThreadNumber(params.threadNumber)}`,
    body: params.organizerReplyToBooking
      ? "Организатор ответил на вашу заявку в личных сообщениях."
      : "У вас новое сообщение.",
    entityType: "DIRECT_THREAD",
    entityId: params.messageId,
    ctaLabel: "Открыть диалог",
    // Keep the notification in the recipient's surface.
    ctaAction: params.recipientSurface === "BUSINESS"
      ? `/business/direct/${params.threadId}`
      : `/me/direct/${params.threadId}`,
  });
}

export interface NotifyDirectClientWaitingParams {
  /** Business staff member to ping through e-mail/Telegram (per-user channel preferences apply). */
  recipientUserId: string;
  threadId: string;
  threadNumber: number;
}

/**
 * One external Direct ping per recipient/thread/waiting cycle, even with
 * overlapping HTTP requests or multiple Next.js workers.
 *
 * A PostgreSQL transaction-scoped advisory lock serializes claims for this
 * exact pair. The notice is inserted in the same transaction before the
 * lock is released, so the next claimant sees it. Delivery is dispatched
 * only AFTER commit, never under the DB lock.
 */
export const DIRECT_WAITING_PING_WINDOW_MS = 30 * 60 * 1000;

export async function notifyDirectClientWaiting(params: NotifyDirectClientWaitingParams) {
  return claimDirectBusinessPing({ recipientUserId: params.recipientUserId, threadId: params.threadId,
    type: "DIRECT_CLIENT_WAITING", title: `Клиент ждёт ответа в ${formatDirectThreadNumber(params.threadNumber)}`,
    body: "Откройте диалог в кабинете, чтобы ответить.",
  });
}

export interface NotifyDirectComplaintOpenedParams {
  complaintId: string;
  threadNumber: number;
  reason: string;
}

/**
 * New Direct complaint → every ADMIN and MODERATOR (both can review complaints).
 * `entityId` is the complaint id (exact dedup per complaint and recipient);
 * the CTA is explicit, so the DIRECT_THREAD entity type is only a grouping hint.
 */
export async function notifyDirectComplaintOpened(params: NotifyDirectComplaintOpenedParams) {
  const staff = await prisma.user.findMany({
    where: { role: { in: ["ADMIN", "MODERATOR"] } },
    select: { id: true },
  });

  const created = [];
  for (const user of staff) {
    const dedup = await checkNotificationDedup(
      user.id,
      "DIRECT_COMPLAINT_OPENED",
      "DIRECT_THREAD",
      params.complaintId,
    );
    if (dedup.isDuplicate) continue;
    created.push(
      await createNotification({
        userId: user.id,
        audience: "ADMIN",
        type: "DIRECT_COMPLAINT_OPENED",
        title: `Новая жалоба на диалог ${formatDirectThreadNumber(params.threadNumber)}`,
        body: `Причина: ${complaintReasonLabel(params.reason)}. Жалоба ожидает рассмотрения.`,
        entityType: "DIRECT_THREAD",
        entityId: params.complaintId,
        ctaLabel: "Открыть жалобы",
        ctaAction: adminPath("/communications/direct/complaints?status=PENDING"),
      }),
    );
  }
  return created;
}

export interface NotifyDirectComplaintResolvedParams {
  complaintId: string;
  reporterUserId: string;
  /** Which cabinet the reporter used: the customer's or the business team's. */
  reporterSurface: "USER" | "BUSINESS";
  threadId: string;
  threadNumber: number;
  outcome: "REVIEWED" | "DISMISSED" | "ACTION_TAKEN";
}

const COMPLAINT_OUTCOME_COPY: Record<
  NotifyDirectComplaintResolvedParams["outcome"],
  { title: string; body: (thread: string) => string }
> = {
  REVIEWED: {
    title: "Жалоба рассмотрена",
    body: (thread) => `Модератор изучил диалог ${thread}. Спасибо, что помогаете делать mamaGo безопаснее.`,
  },
  ACTION_TAKEN: {
    title: "По вашей жалобе приняты меры",
    body: (thread) => `Модератор проверил диалог ${thread} и принял меры. Спасибо за обращение.`,
  },
  DISMISSED: {
    title: "Жалоба рассмотрена",
    body: (thread) => `Модератор проверил диалог ${thread} и не нашёл нарушений.`,
  },
};

/**
 * Complaint decision → the reporter. Canned text only: the moderator's internal
 * resolution note is admin-only and is never copied into the notification.
 */
export async function notifyDirectComplaintResolved(params: NotifyDirectComplaintResolvedParams) {
  const dedup = await checkNotificationDedup(
    params.reporterUserId,
    "DIRECT_COMPLAINT_RESOLVED",
    "DIRECT_THREAD",
    params.complaintId,
  );
  if (dedup.isDuplicate) return null;

  const copy = COMPLAINT_OUTCOME_COPY[params.outcome];
  return createNotification({
    userId: params.reporterUserId,
    audience: params.reporterSurface,
    type: "DIRECT_COMPLAINT_RESOLVED",
    title: copy.title,
    body: copy.body(formatDirectThreadNumber(params.threadNumber)),
    entityType: "DIRECT_THREAD",
    entityId: params.complaintId,
    ctaLabel: "Открыть диалог",
    ctaAction: params.reporterSurface === "BUSINESS"
      ? `/business/direct/${params.threadId}`
      : `/me/direct/${params.threadId}`,
  });
}
