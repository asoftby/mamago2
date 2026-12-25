import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { DashboardBooking } from "@/components/business/dashboard/DashboardBookings";

const TITLE = { select: { title: true } } as const;

/** Три записи для главной: новые всегда сверху, остальные по дате заявки. businessId — только из проверенного владения. */
export async function getDashboardBookings(businessId: string): Promise<DashboardBooking[]> {
  const latest = (status: Prisma.BookingRequestWhereInput["status"]) => prisma.bookingRequest.findMany({
    where: { businessId, kind: "STANDARD", status },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: {
      id: true, customerName: true, status: true, requestedDate: true, requestedTime: true, startsAt: true,
      activity: TITLE, offer: TITLE, place: TITLE,
    },
  });
  const [fresh, other] = await Promise.all([latest("NEW"), latest({ not: "NEW" })]);
  const rows = [...fresh, ...other].slice(0, 3);
  return rows.map((row) => ({
    id: row.id,
    customerName: row.customerName,
    status: row.status,
    title: (row.activity ?? row.offer ?? row.place)?.title ?? null,
    date: row.requestedDate ?? row.startsAt,
    time: row.requestedTime,
  }));
}
