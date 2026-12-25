import "server-only";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { currentSubscriptionQuery, pastDueSubscription, type ClientSearchInput } from "./client360Model";

const PAGE_SIZE = 25;

// Call only after an ADMIN authorization check at the entry point.
export async function listCrmClients({ search, filter, page: requestedPage }: ClientSearchInput) {
  const conditions: Prisma.BusinessWhereInput[] = [];
  if (search) {
    conditions.push({
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { legalName: { contains: search, mode: "insensitive" } },
        { unp: { contains: search } },
        { phone: { contains: search } },
        { owner: { email: { contains: search, mode: "insensitive" } } },
      ],
    });
  }
  if (filter === "approved") conditions.push({ verificationStatus: "APPROVED" });
  if (filter === "pending") conditions.push({ verificationStatus: { in: ["PENDING", "NEEDS_INFO"] } });
  if (filter === "disabled") conditions.push({ operationalStatus: { not: "ACTIVE" } });
  const where: Prisma.BusinessWhereInput = conditions.length ? { AND: conditions } : {};

  const total = await prisma.business.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const now = new Date();
  const clients = await prisma.business.findMany({
    where,
    select: {
      id: true,
      name: true,
      unp: true,
      verificationStatus: true,
      operationalStatus: true,
      updatedAt: true,
      owner: { select: { email: true } },
      billingAccount: {
        select: {
          currency: true,
          depositBalance: true,
          _count: { select: { subscriptions: { where: pastDueSubscription() } } },
          subscriptions: {
            ...currentSubscriptionQuery(now),
            select: {
              plan: { select: { name: true } },
            },
          },
        },
      },
      _count: { select: { places: true, activities: true } },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  return {
    total, totalPages, page, filter,
    clients: clients.map((client) => ({
      ...client,
      updatedAt: client.updatedAt.toISOString(),
      billingAccount: client.billingAccount && {
        ...client.billingAccount,
        depositBalance: client.billingAccount.depositBalance.toNumber(),
      },
    })),
  };
}

export type CrmClientRegistryResult = Awaited<ReturnType<typeof listCrmClients>>;
