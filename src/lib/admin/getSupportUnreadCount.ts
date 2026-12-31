import prisma from "@/lib/prisma";

/** Непрочитанные сообщения поддержки: у администратора или у владельца бизнеса. */
export function getSupportUnreadCount(userId: string, audience: "ADMIN" | "BUSINESS" = "ADMIN") {
  const type = audience === "ADMIN" ? "SUPPORT_STAFF_MESSAGE" : "SUPPORT_BUSINESS_REPLY";
  return prisma.notification.count({
    where: { userId, audience, type, readAt: null, archivedAt: null },
  });
}
