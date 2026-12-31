import type { ReactNode } from "react";
import type { ShiftCtaContext } from "@/lib/offer/offerPageTypes";
import { PublicOfferHero, type PublicOfferHeroProps } from "./PublicOfferHero";
import { EventBlock } from "@/components/event-page/EventBlock";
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
  /** Цены групп уже показаны в `classGroupsSlot`: общий прайс не повторяем. */
  classPricesShown?: boolean;
  /** «Где» and reviews, supplied by the page so they sit in the reading column. */
  afterAbout?: ReactNode;
};

/** Adapts existing presentation data only. No booking, save or CTA policy lives here. */
export function PublicOfferContent(props: Props) {
  const { data, onShiftCta, onSaveShift, onItemCta, classGroupsSlot, classPricesShown = false } = props;
  const description =
    data.about?.filter(isRichTextMeaningful).join("\n") ||
    data.description ||
    "";
  const priceData = parsePriceData(data.pricing.rawPriceItems);
  const showTariffs = publicOfferShowsPaidPrices(data.pricing);
  const priceItems = !showTariffs || classPricesShown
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
  const details = (
    <>
      {facts.length > 0 && (
        <dl className="mt-6 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {facts.map((fact) => (
            <div key={fact.id} className="rounded-[18px] bg-[#F6F1E9] px-3.5 py-3">
              <dt className="text-[13px] text-[#6F675F]">{fact.label}</dt>
              <dd className="m-0 mt-0.5 text-[15px] font-semibold leading-snug text-[#141210]">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {classGroupsSlot}
      {isRichTextMeaningful(description) && (
        <EventBlock title={classGroupsSlot ? "Что будет" : "О предложении"}>
          <EventRichDescription htmlContent={description} collapsedHeight={264} appearance="plain" />
        </EventBlock>
      )}
      {props.afterAbout}
      {data.partyServiceDetails && data.partyServiceDetails.length > 0 && (
        <EventBlock title="Подробности">
          <dl className="m-0" data-testid="party-service-details">
            {data.partyServiceDetails.map((row) => (
              <div key={row.label} className="border-b border-[#ECE6DD] py-3">
                <dt className="text-[14px] text-[#6F675F]">{row.label}</dt>
                <dd className="m-0 min-w-0 break-words text-[16px] text-[#141210]">{row.value}</dd>
              </div>
            ))}
          </dl>
        </EventBlock>
      )}
      {data.packageComposition && (
        <EventBlock title="Что входит в праздник">
          {data.packageComposition.included.length > 0 && (
            <ul>
              {data.packageComposition.included.map((item) => (
                <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[#ECE6DD] py-3">
                  <span className="min-w-0 break-words text-[16px] text-[#141210]">{item.title}</span>
                  <span className="text-[14px] text-[#6F675F]">{item.ruleLabel}</span>
                </li>
              ))}
            </ul>
          )}
          {data.packageComposition.addons.length > 0 && (
            <div className="mt-6">
              <h3 className="text-[16px] font-semibold text-[#141210]">Можно добавить</h3>
              <ul>
                {data.packageComposition.addons.map((addon) => (
                  <li key={addon.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[#ECE6DD] py-3">
                    <span className="min-w-0 break-words text-[16px] text-[#141210]">{addon.title}</span>
                    <span className="text-[14px] text-[#6F675F]">
                      {addon.priceDeltaLabel ? renderCurrencyText(addon.priceDeltaLabel) : "Цена по запросу"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-4 text-[14px] text-[#6F675F]">
            Состав можно изменить при заказе по правилам организатора. Итоговую цену покажем перед отправкой заявки.
          </p>
        </EventBlock>
      )}
      {data.perks && data.perks.length > 0 && (
        <EventBlock title="Что вас ждёт">
          <div className="grid gap-2 sm:grid-cols-2">
            {data.perks.map((perk, index) => (
              <div key={index} className="rounded-[20px] bg-[#F6F1E9] p-4">
                <p className="text-[19px] font-semibold text-[#141210]">{perk.stat}</p>
                <p className="text-[16px] text-[#141210]">{perk.label}</p>
                {perk.desc && <p className="text-[14px] text-[#6F675F]">{perk.desc}</p>}
              </div>
            ))}
          </div>
        </EventBlock>
      )}
      {priceItems.length > 0 ||
      isRichTextMeaningful(priceDetails) ||
      priceData.note.trim() ||
      (showTariffs && data.pricing.discounts?.length) ? (
        <EventBlock title={classPricesShown ? "Условия оплаты" : "Сколько стоит"}>
          <PriceListBlock items={priceItems} note={priceData.note} showHeader={false} />
          {isRichTextMeaningful(priceDetails) && <RichContentRenderer html={priceDetails} />}
          {showTariffs &&
            data.pricing.discounts?.map((discount, index) => (
              <p key={index} className="my-3 text-[14px] text-[#141210]">
                <strong className="mr-3 text-brand">{discount.rate}</strong>
                {discount.label}
              </p>
            ))}
          {data.pricing.promotionSubtitle && (
            <p className="text-[14px] text-[#6F675F]">{data.pricing.promotionSubtitle}</p>
          )}
        </EventBlock>
      ) : null}
      {!classGroupsSlot && data.schedule && data.schedule.items.length > 0 && (
        <EventBlock title={data.schedule.type === "shifts" ? "Выберите удобную смену" : "Выберите подходящую группу"}>
          <OfferSchedule
            showHeading={false}
            type={data.schedule.type}
            items={data.schedule.items}
            onShiftCta={onShiftCta}
            onSaveShift={onSaveShift}
            onItemCta={onItemCta}
          />
        </EventBlock>
      )}
      {hours && (hours.lines.length > 0 || hours.closedDates.length > 0) && (
        <EventBlock title="Режим работы">
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-[#141210]">
            {hours.lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
          {hours.closedDates.length > 0 && (
            <p className="mt-3 text-[14px] text-[#6F675F]">
              Выходные даты: {hours.closedDates.map((date) => date.split("-").reverse().join(".")).join(", ")}
            </p>
          )}
        </EventBlock>
      )}
      <OfferUniqueSections data={data} />
      <FaqSection items={data.faqItems} className="!border-t-0" />
    </>
  );
  return <PublicOfferHero {...props} priceLabel={priceLabel} details={details} />;
}
