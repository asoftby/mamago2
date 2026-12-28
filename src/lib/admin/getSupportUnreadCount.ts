import prisma from "@/lib/prisma";

/** Непрочитанные сообщения поддержки у конкретного администратора. */
export function getSupportUnreadCount(userId: string) {
  return prisma.notification.count({
    where: { userId, audience: "ADMIN", type: "SUPPORT_STAFF_MESSAGE", readAt: null, archivedAt: null },
  });
}
