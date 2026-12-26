"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { formatRuShortDayMonthRange } from "@/lib/formatters/date";
import { listBoostTargetRegions } from "@/server/geo/boostRegionTargeting";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { getBusinessAdvertisingBalance } from "@/server/services/billing/billingBusiness.service";
import { getConfiguredBoostOptions } from "@/server/services/billing/boostPurchase.service";
import { canPurchasePaidBoost } from "@/server/services/billing/paidBoostAuthorization";
import {
  createDailyFreeBoost, DailyFreeBoostTargetError, DailyFreeBoostUnavailableError, getFreeBoostDialogState,
} from "@/server/services/promotion/dailyFreeBoost.service";

const REGION_LABEL: Record<string, string> = {
  "minskaya-oblast": "Минск и область",
  "brestskaya-oblast": "Брест и область",
  "vitebskaya-oblast": "Витебск и область",
  "gomelskaya-oblast": "Гомель и область",
  "grodnenskaya-oblast": "Гродно и область",
  "mogilevskaya-oblast": "Могилёв и область",
};

/** Карточка и область каждой публикации — двумя выборками, без запроса на каждую. */
async function getPublicationDetails(eventIds: string[], offerIds: string[], minskRegionId: string | undefined) {
  const place = { select: { cityId: true } };
  const [events, offers] = await Promise.all([
    eventIds.length ? prisma.activity.findMany({
      where: { id: { in: eventIds } },
      select: {
        id: true, cityId: true, place, venue: place, nextOccurrenceAt: true,
        coverImageUrl: true, coverImage: { select: { publicUrl: true } }, eventCategory: { select: { nameRu: true } },
      },
    }) : [],
    offerIds.length ? prisma.offer.findMany({
      where: { id: { in: offerIds } },
      select: { id: true, cityId: true, place, coverImage: true },
    }) : [],
  ]);
  const rows = [
    ...events.map((e) => ({
      id: e.id, cityId: e.cityId ?? e.place?.cityId ?? e.venue?.cityId,
      imageUrl: e.coverImage?.publicUrl ?? e.coverImageUrl,
      categoryLabel: e.eventCategory?.nameRu ?? "Событие",
      metaLabel: e.nextOccurrenceAt ? formatRuShortDayMonthRange(e.nextOccurrenceAt.toISOString(), null) : undefined,
    })),
    ...offers.map((o) => ({
      id: o.id, cityId: o.cityId ?? o.place?.cityId,
      imageUrl: o.coverImage, categoryLabel: "Предложение", metaLabel: undefined,
    })),
  ];
  const cityIds = [...new Set(rows.flatMap((row) => (row.cityId ? [row.cityId] : [])))];
  const cities = cityIds.length
    ? await prisma.city.findMany({ where: { id: { in: cityIds } }, select: { id: true, slug: true, regionId: true } })
    : [];
  // Минск показывается вместе с Минской областью — так же, как в ленте.
  const regionOfCity = new Map(cities.map((c) => [c.id, c.slug === "minsk" ? minskRegionId : c.regionId]));
  return new Map(rows.map((row) => [row.id, {
    regionId: (row.cityId && regionOfCity.get(row.cityId)) || null,
    imageUrl: row.imageUrl ?? null,
    categoryLabel: row.categoryLabel,
    metaLabel: row.metaLabel,
  }]));
}

/** Всё для окна продвижения одним запросом; сама покупка проверяет права и цену заново. */
export async function getBoostDialogStateAction() {
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, error: "Сессия истекла." };
  const business = await getMyBusiness(user.id);
  if (!business) return { ok: false as const, error: "Бизнес не найден." };

  const [free, balance, member, regions] = await Promise.all([
    getFreeBoostDialogState({ businessId: business.id, userId: user.id }),
    getBusinessAdvertisingBalance(business.id),
    canPurchasePaidBoost(user.id, business.id),
    listBoostTargetRegions(),
  ]);
  // Только то, что сейчас показывается в каталоге.
  const eligible = free.candidates.filter((c) => c.eligible);
  const idsOf = (type: "EVENT" | "OFFER") => eligible.filter((c) => c.publicationType === type).map((c) => c.id);
  const details = await getPublicationDetails(
    idsOf("EVENT"), idsOf("OFFER"), regions.find((r) => r.slug === "minskaya-oblast")?.id,
  );
  let options: ReturnType<typeof getConfiguredBoostOptions> = [];
  try {
    options = getConfiguredBoostOptions();
  } catch (error) {
    console.error("[boost] price configuration", error);
  }

  return {
    ok: true as const,
    data: {
      publications: eligible.map((c) => ({
        id: c.id, publicationType: c.publicationType, title: c.title, endsAt: c.activeBoostUntil,
        ...details.get(c.id)!,
      })),
      regions: regions.map((r) => ({
        id: r.id,
        label: REGION_LABEL[r.slug] ?? r.name,
      })),
      // Раз в 24 часа одна публикация поднимается бесплатно, без списания с баланса.
      free: { available: free.availableToday, nextAt: free.nextFreeAt },
      balance: balance ?? 0,
      options,
      allowed: business.operationalStatus === "ACTIVE" && member,
    },
  };
}

const freeBoostSchema = z.object({ publicationId: z.string().min(1), publicationType: z.enum(["EVENT", "OFFER"]) });

/** Бесплатное поднятие на сутки. Суточный лимит и права на публикацию проверяет сервис. */
export async function createDailyFreeBoostAction(input: z.input<typeof freeBoostSchema>) {
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, error: "Сессия истекла." };
  const business = await getMyBusiness(user.id);
  if (!business) return { ok: false as const, error: "Бизнес не найден." };
  const parsed = freeBoostSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Не удалось определить публикацию." };
  try {
    const boost = await createDailyFreeBoost({ businessId: business.id, userId: user.id, ...parsed.data });
    for (const path of ["/business/dashboard", "/business/publications", "/business/boost"]) revalidatePath(path);
    return { ok: true as const, endsAt: boost.endAt.toISOString() };
  } catch (error) {
    if (error instanceof DailyFreeBoostTargetError || error instanceof DailyFreeBoostUnavailableError) {
      return { ok: false as const, error: error.message };
    }
    console.error("[boost] free", error);
    return { ok: false as const, error: "Не удалось поднять публикацию." };
  }
}
