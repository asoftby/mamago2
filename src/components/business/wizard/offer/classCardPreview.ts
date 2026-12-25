/** Форма мастера → карточка родителя: предпросмотр строится той же функцией, что и каталог. */
import { extractPlainTextFromHtml } from "@/lib/richtext/utils";
import { buildClassCard, classTariffPrice, type ClassCard } from "@/lib/offers/classCard";
import { classPriceFrom } from "@/lib/offers/classDisplay";
import { parseSeats } from "@/lib/offers/offerClassSchedule";
import { buildClassContentInput, classSectionLabel, groupDuration, groupName, groupProfile } from "./classOfferForm";
import type { OfferFormData } from "./types";

export function classCardFromForm(data: OfferFormData): ClassCard {
  const content = buildClassContentInput(data);
  const regular = data.productType === "REGULAR_ACTIVITY";
  const prices = data.pricingMode === "single"
    ? [{ title: "", price: data.singlePrice }]
    : data.pricingOptions.map((option) => ({ title: option.title, price: option.price }));
  const method = data.schedule.bookingMethod;
  return buildClassCard({
    id: "preview",
    productType: data.productType ?? null,
    title: data.title,
    imageUrl: data.coverImage || null,
    sectionLabel: classSectionLabel(data) || "Занятие",
    place: data.placeTitle ? { name: data.placeTitle, address: "" } : null,
    description: extractPlainTextFromHtml(data.shortDescription || data.description || ""),
    format: data.classContent.format,
    onlinePlatform: data.classContent.onlinePlatform,
    languages: content?.languages ?? [],
    directions: content?.directions ?? [],
    ageGroups: data.classContent.ageGroups,
    groups: regular ? data.schedule.classSchedule.groups.map((group, index) => ({
      id: group.id,
      title: groupName(group, index),
      ageGroups: groupProfile(data.classContent, group.id).ageGroups,
      format: groupProfile(data.classContent, group.id).format,
      days: group.days,
      time: group.days.length ? group.time : "",
      durationMin: groupDuration(data, group),
      capacity: parseSeats(group.seats),
      period: group.period ?? null,
      tariffs: group.tariffs ?? [],
    })) : [],
    dates: data.schedule.classSchedule.dates.filter((item) => item.date)
      .map((item) => `${item.date.split("-").reverse().join(".")} в ${item.time}`),
    singlePrice: classPriceFrom(prices) || classTariffPrice(prices[0]?.price ?? ""),
    teachers: content?.teachers ?? [],
    whatToBring: data.classConditions.whatToBring,
    parentPresence: data.classConditions.parentPresence,
    features: data.classConditions.features,
    action: method === "NONE" ? "NONE" : method === "EXTERNAL" ? "EXTERNAL" : "REQUEST",
    externalUrl: null,
  });
}
