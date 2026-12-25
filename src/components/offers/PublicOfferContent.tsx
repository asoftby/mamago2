import type { ReactNode } from "react";
import type { ShiftCtaContext } from "@/lib/offer/offerPageTypes";
import { PublicOfferHero, type PublicOfferHeroProps } from "./PublicOfferHero";
import { PublicationFactsStrip } from "@/components/publication-page/PublicationFactsStrip";
import { PublicationAboutSection } from "@/components/publication-page/PublicationAboutSection";
import { PublicationSection } from "@/components/publication-page/PublicationSection";
import { PublicationSectionHeading } from "@/components/publication-page/PublicationSectionHeading";
import { EventRichDescription } from "@/components/event-page/EventRichDescription";
import { RichContentRenderer } from "@/components/content/RichContentRenderer";
import { PriceListBlock } from "@/components/shared/PriceListBlock";
import { FaqSection } from "@/components/public/FaqSection";
import { OfferUniqueSections } from "./OfferAccordion";
import { OfferSchedule } from "./OfferSchedule";
import { parsePriceData } from "@/lib/priceItems";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { isRichTextMeaningful } from "@/lib/richtext/utils";
import { publicOfferPriceLabel, publicOfferShowsPaidPrices } from "./publicOfferPriceLabel";

type Props = PublicOfferHeroProps & {
  onShiftCta: (ctx: ShiftCtaContext) => void;
  onSaveShift: (ctx: ShiftCtaContext) => void;
  onItemCta: (itemId: string) => void;
  /** Группы занятия; вместо общего блока расписания. */
  classGroupsSlot?: ReactNode;
};

/** Adapts existing presentation data only. No booking, save or CTA policy lives here. */
export function PublicOfferContent(props: Props) {
  const { data, onShiftCta, onSaveShift, onItemCta, classGroupsSlot } = props;
  const description =
    data.about?.filter(isRichTextMeaningful).join("\n") ||
    data.description ||
    "";
  const priceData = parsePriceData(data.pricing.rawPriceItems);
  const showTariffs = publicOfferShowsPaidPrices(data.pricing);
  const priceItems = !showTariffs
    ? []
    : priceData.items.length
      ? priceData.items
      : (data.pricing.options ?? []).map((item) => ({
          ...item,
          label: item.title,
          unit: "",
        }));
  const priceDetails = [
    data.pricing.priceCaption,
    data.pricing.promotionDetails,
  ]
    .filter((value): value is string =>
      Boolean(value && isRichTextMeaningful(value)),
    )
    .join("\n");
  const facts = data.metaGrid.filter((fact) => fact.value?.trim());
  const priceLabel = publicOfferPriceLabel(data.pricing, props.priceLabel);
  const hours = data.openingHours;
  return (
    <>
      <PublicOfferHero {...props} priceLabel={priceLabel} />
      <PublicationFactsStrip facts={facts} />
      {isRichTextMeaningful(description) && (
        <PublicationAboutSection
          kicker="О предложении"
          title="Описание предложения"
        >
          <EventRichDescription
            htmlContent={description}
            collapsedHeight={960}
            className="border-t-0 pt-0"
          />
        </PublicationAboutSection>
      )}
      {classGroupsSlot}
      {data.partyServiceDetails && data.partyServiceDetails.length > 0 && (
        <PublicationSection className="py-14 md:py-16">
          <PublicationSectionHeading kicker="Об услуге" title="Подробности" />
          <dl className="divide-y divide-border/70 border-y border-border/70" data-testid="party-service-details">
            {data.partyServiceDetails.map((row) => (
              <div key={row.label} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-6">
                <dt className="text-sm text-text-muted">{row.label}</dt>
                <dd className="min-w-0 break-words text-base text-text-main">{row.value}</dd>
              </div>
            ))}
          </dl>
        </PublicationSection>
      )}
      {data.packageComposition && (
        <PublicationSection className="py-14 md:py-16">
          <PublicationSectionHeading kicker="Состав пакета" title="Что входит в праздник" />
          {data.packageComposition.included.length > 0 && (
            <ul className="divide-y divide-border/70 border-y border-border/70">
              {data.packageComposition.included.map((item) => (
                <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                  <span className="min-w-0 break-words text-base text-text-main">{item.title}</span>
                  <span className="text-sm text-text-muted">{item.ruleLabel}</span>
                </li>
              ))}
            </ul>
          )}
          {data.packageComposition.addons.length > 0 && (
            <div className="mt-8 space-y-3">
              <h3 className="text-base font-semibold text-text-main">Можно добавить</h3>
              <ul className="divide-y divide-border/70 border-y border-border/70">
                {data.packageComposition.addons.map((addon) => (
                  <li key={addon.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                    <span className="min-w-0 break-words text-base text-text-main">{addon.title}</span>
                    <span className="text-sm text-text-muted">
                      {addon.priceDeltaLabel ? renderCurrencyText(addon.priceDeltaLabel) : "Цена по запросу"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-4 text-sm text-text-muted">
            Состав можно изменить при заказе по правилам организатора. Итоговую цену покажем перед отправкой заявки.
          </p>
        </PublicationSection>
      )}
      {data.perks && data.perks.length > 0 && (
        <PublicationSection className="py-14 md:py-16">
          <PublicationSectionHeading
            kicker="Особенности"
            title="Что вас ждёт"
          />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {data.perks.map((perk, index) => (
              <div key={index} className="space-y-2">
                <p className="text-xl font-semibold text-text-main">
                  {perk.stat}
                </p>
                <p className="text-base text-text-main">{perk.label}</p>
                {perk.desc && (
                  <p className="text-sm text-text-muted">{perk.desc}</p>
                )}
              </div>
            ))}
          </div>
        </PublicationSection>
      )}
      {priceItems.length > 0 ||
      isRichTextMeaningful(priceDetails) ||
      priceData.note.trim() ||
      (showTariffs && data.pricing.discounts?.length) ? (
        <PublicationSection className="py-14 md:py-16">
          <PublicationSectionHeading
            kicker="Стоимость"
            title="Сколько это стоит"
          />
          <PriceListBlock
            items={priceItems}
            note={priceData.note}
            showHeader={false}
          />
          {isRichTextMeaningful(priceDetails) && <RichContentRenderer html={priceDetails} />}
          {showTariffs &&
            data.pricing.discounts?.map((discount, index) => (
              <p key={index} className="my-3 text-sm text-text-main">
                <strong className="mr-3 text-brand">{discount.rate}</strong>
                {discount.label}
              </p>
            ))}
          {data.pricing.promotionSubtitle && (
            <p className="text-sm text-text-muted">
              {data.pricing.promotionSubtitle}
            </p>
          )}
        </PublicationSection>
      ) : null}
      <FaqSection items={data.faqItems} className="!border-t-0" />
      {!classGroupsSlot && data.schedule && data.schedule.items.length > 0 && (
        <PublicationSection className="py-14 md:py-16">
          <PublicationSectionHeading
            kicker="Расписание"
            title={
              data.schedule.type === "shifts"
                ? "Выберите удобную смену"
                : "Выберите подходящую группу"
            }
          />
          <OfferSchedule
            showHeading={false}
            type={data.schedule.type}
            items={data.schedule.items}
            onShiftCta={onShiftCta}
            onSaveShift={onSaveShift}
            onItemCta={onItemCta}
          />
        </PublicationSection>
      )}
      {hours && (hours.lines.length > 0 || hours.closedDates.length > 0) && (
        <PublicationSection className="py-14 md:py-16">
          <PublicationSectionHeading
            kicker="Когда можно прийти"
            title="Режим работы"
          />
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-main">
            {hours.lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
          {hours.closedDates.length > 0 && (
            <p className="mt-3 text-sm text-text-muted">
              Выходные даты:{" "}
              {hours.closedDates
                .map((date) => date.split("-").reverse().join("."))
                .join(", ")}
            </p>
          )}
        </PublicationSection>
      )}
      <OfferUniqueSections data={data} />
    </>
  );
}
