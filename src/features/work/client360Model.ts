import { verifiedBusinessContactPhone } from "@/lib/phone-verification/businessContactVerification.shared";
import type { Prisma } from "@prisma/client";
import { BUSINESS_VERIFICATION_STATUS_LABELS_RU, SUBSCRIPTION_STATUS_LABELS_RU } from "@/lib/admin/labels.ru";
import { adminPath } from "@/lib/routing/surface";

export type ClientFilter = "all" | "approved" | "pending" | "disabled";
export const CLIENT_FILTERS: { value: ClientFilter; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "approved", label: "Подтверждённые" },
  { value: "pending", label: "Нужна проверка" },
  { value: "disabled", label: "Отключённые" },
];

export const VERIFICATION_LABELS = BUSINESS_VERIFICATION_STATUS_LABELS_RU;
export const SUBSCRIPTION_LABELS = SUBSCRIPTION_STATUS_LABELS_RU;

export function parseClientFilter(input?: string): ClientFilter {
  return CLIENT_FILTERS.find((item) => item.value === input)?.value ?? "all";
}

export function parseClientPage(input?: string): number {
  const page = Number(input);
  return Number.isSafeInteger(page) && page > 0 ? Math.min(page, 10000) : 1;
}

// Match billing/cabinet.currentPlan before limiting the result.
export function currentSubscriptionQuery(now = new Date()) {
  return {
    where: {
      currentPeriodStart: { lte: now },
      currentPeriodEnd: { gt: now },
      status: { in: ["ACTIVE", "TRIALING"] },
    },
    orderBy: [{ currentPeriodEnd: "desc" }, { id: "asc" }],
    take: 1,
  } satisfies Prisma.SubscriptionFindManyArgs;
}

export function crmClientPath(id: string): string {
  return adminPath("/work/clients/" + encodeURIComponent(id));
}

export const CRM_CLIENT_SEARCH_ENDPOINT = "/api/admin/work/clients/search";
export type ClientSearchInput = { search: string; filter: ClientFilter; page: number };

export function parseClientSearchInput(input: unknown): ClientSearchInput | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { search, filter, page } = input as Record<string, unknown>;
  if (typeof search !== "string" || search.length > 100
    || typeof filter !== "string" || !CLIENT_FILTERS.some((item) => item.value === filter)
    || typeof page !== "number" || !Number.isSafeInteger(page) || page < 1 || page > 10000) return null;
  return { search: search.trim(), filter: parseClientFilter(filter), page };
}

// Same status as billing admin attention; not a calculation of debt.
export function pastDueSubscription() {
  return { status: "PAST_DUE" } satisfies Prisma.SubscriptionWhereInput;
}

export function hasVerifiedClientPhone(client: {
  phone: string | null;
  contactPhoneVerifiedAt: Date | null;
  owner: {
    phoneE164: string | null;
    phoneVerifiedAt: Date | null;
    businessContactVerifiedPhoneE164: string | null;
    businessContactPhoneVerifiedAt: Date | null;
  };
}): boolean {
  return Boolean(verifiedBusinessContactPhone({
    phoneE164: client.phone,
    existingBusinessPhoneE164: client.phone,
    existingBusinessContactPhoneVerifiedAt: client.contactPhoneVerifiedAt,
    accountPhoneE164: client.owner.phoneE164,
    accountPhoneVerifiedAt: client.owner.phoneVerifiedAt,
    businessContactVerifiedPhoneE164: client.owner.businessContactVerifiedPhoneE164,
    businessContactPhoneVerifiedAt: client.owner.businessContactPhoneVerifiedAt,
  }));
}

export function overduePeriod(now: Date) {
  return { currentPeriodStart: { lte: now }, currentPeriodEnd: { gt: now }, status: "PAST_DUE" } satisfies Prisma.SubscriptionWhereInput;
}
