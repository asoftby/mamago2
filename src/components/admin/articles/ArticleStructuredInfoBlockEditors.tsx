"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { ChevronRight, MapPin, Plus, Trash2 } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceSelect } from "@/components/ui/card-select";
import { DateField } from "@/components/ui/date-field";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { OpeningHoursEditor } from "@/components/openingHours/OpeningHoursEditor";
import { EventLocationMapModal as PlaceMapModal } from "@/components/business/wizard/event/steps/location/EventLocationMapModal";
import { PlaceSearchInput } from "@/components/business/place/PlaceSearchInput";
import { SharedContactsDataSchema, formatAddressFromGoogleComponents, type SharedContactsData } from "@/domain/contacts/structuredContacts";
import { SharedPriceDataSchema, type SharedPriceData } from "@/domain/pricing/structuredPrice";
import { SharedOpeningHoursDataSchema, type SharedOpeningHoursData } from "@/domain/opening-hours/structuredOpeningHours";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { cn } from "@/lib/utils";
import { randomId } from "@/lib/utils/randomId";
import { withHttps } from "@/lib/utils/withHttps";
import { prepareArticleContactsForSave, type ArticleInfoData, type ArticleInfoLocation } from "@/lib/publications/articleMvp";
import { PHONE_LABEL_MAX_LENGTH } from "@/lib/phones/normalizePhones";
import {
  addExceptionInterval,
  contactsDraftFieldErrors,
  contactsSummary,
  hoursSummary,
  locationsSummary,
  priceForMode,
  priceSummary,
  socialKindFromUrl,
  removeExceptionInterval,
  updateExceptionInterval,
} from "./ArticleStructuredInfoBlockEditorHelpers";

const InternationalPhoneInput = dynamic(
  () => import("@/components/phone/InternationalPhoneInput").then((module) => module.InternationalPhoneInput),
  { ssr: false },
);

const clean = (value: string) => value.trim() || undefined;
const validationMessage = (value: unknown, schema: { safeParse: (value: unknown) => { success: boolean } }) =>
  schema.safeParse(value).success ? null : "Проверьте заполненные поля: email, ссылки, суммы и время должны быть корректными.";

function ArticleInfoLocationEditor({ value, index, onChange, onRemove, onOpenMap }: {
  value: ArticleInfoLocation;
  index: number;
  onChange: (value: ArticleInfoLocation) => void;
  onRemove: () => void;
  onOpenMap: () => void;
}) {
  return <div className="space-y-3 rounded-lg border border-border p-3">
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm font-medium">Адрес {index + 1}</p>
      <Delete onClick={onRemove} label={`Удалить адрес ${index + 1}`} />
    </div>
    <Field label="Подпись"><Input placeholder="Например: ТЦ Galileo (необязательно)" value={value.label ?? ""} onChange={(e) => onChange({ ...value, label: clean(e.target.value) })} /></Field>
    <Field label="Адрес">
      <PlaceSearchInput
        initialValue={value.address ?? ""}
        onInputChange={(address) => onChange({ ...value, address: clean(address), mapUrl: undefined })}
        onPlaceSelect={({ placeName, lat, lng, formattedAddr, addressJson }) => onChange({
          ...value,
          address: clean(formatAddressFromGoogleComponents(addressJson, formattedAddr || placeName)),
          coordinates: { latitude: lat, longitude: lng },
          mapUrl: undefined,
        })}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="button" variant="link" className="h-auto gap-1.5 px-0 py-0 text-sm" onClick={onOpenMap}><MapPin className="h-4 w-4" />Указать точку на карте</Button>
        {value.coordinates ? <span className="text-xs text-muted-foreground">Точка на карте выбрана</span> : null}
      </div>
    </Field>
  </div>;
}

type InfoSection = "locations" | "contacts" | "price" | "hours";

const SECTION_TITLES: Record<InfoSection, string> = { locations: "Адреса", contacts: "Контакты", price: "Стоимость", hours: "Режим работы" };

const emptyPrice = (): SharedPriceData => ({ mode: "UNKNOWN", currency: "BYN", min: null, max: null, items: [], note: "" });

const emptyHours = (): SharedOpeningHoursData => ({
  mode: "WEEKLY",
  timezone: "Europe/Minsk",
  rules: (["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const).map((dayOfWeek) => ({ dayOfWeek, isOpen: false, allDay: false, intervals: [] })),
  exceptions: [],
});

export function ArticleInfoBlockEditor({ value, onChange }: { value: ArticleInfoData; onChange: (value: ArticleInfoData) => void }) {
  const [section, setSection] = useState<InfoSection | null>(null);
  const [mapIndex, setMapIndex] = useState<number | null>(null);
  const contacts: SharedContactsData = { phones: value.phones, email: value.email, website: value.website, socials: value.socials };
  const updateLocation = (index: number, next: ArticleInfoLocation) =>
    onChange({ ...value, locations: value.locations.map((item, i) => (i === index ? next : item)) });
  const mapped = mapIndex === null ? undefined : value.locations[mapIndex];

  const rows: Array<{ key: InfoSection; summary: string; invalid: boolean }> = [
    { key: "locations", summary: locationsSummary(value.locations), invalid: false },
    { key: "contacts", summary: contactsSummary(contacts), invalid: !SharedContactsDataSchema.safeParse(prepareArticleContactsForSave(contacts)).success },
    { key: "price", summary: priceSummary(value.price), invalid: Boolean(value.price) && !SharedPriceDataSchema.safeParse(value.price).success },
    { key: "hours", summary: hoursSummary(value.openingHours), invalid: Boolean(value.openingHours) && !SharedOpeningHoursDataSchema.safeParse(value.openingHours).success },
  ];
  const removable = section === "price" ? Boolean(value.price) : section === "hours" ? Boolean(value.openingHours) : false;

  return <div className="space-y-2">
    {rows.map((row) => (
      <button key={row.key} type="button" onClick={() => setSection(row.key)} className="flex min-h-16 w-full cursor-pointer touch-manipulation items-center gap-3 rounded-2xl border border-border px-4 py-2 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-brand">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">{SECTION_TITLES[row.key]}</span>
          <span className={row.invalid ? "block truncate text-sm text-destructive" : "block truncate text-sm text-muted-foreground"}>{row.invalid ? "Проверьте поля" : row.summary || "Не указано"}</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
      </button>
    ))}

    <ResponsiveOverlay
      open={section !== null && mapIndex === null}
      onOpenChange={(open) => { if (!open) setSection(null); }}
      a11yTitle={section ? SECTION_TITLES[section] : ""}
      title={section ? SECTION_TITLES[section] : ""}
      bodyClassName="soft-form overflow-y-auto overscroll-contain p-4"
      footer={<div className="soft-form flex items-center gap-3 px-4 py-3">
        {removable ? <Button type="button" variant="ghost" className="h-14 rounded-full px-4 text-base font-semibold text-destructive hover:text-destructive" onClick={() => { onChange(section === "price" ? { ...value, price: undefined } : { ...value, openingHours: undefined }); setSection(null); }}>Очистить</Button> : null}
        <Button type="button" className="h-14 flex-1 rounded-full text-base font-semibold" onClick={() => setSection(null)}>Готово</Button>
      </div>}
    >
      {section === "locations" ? <div className="space-y-3">
        {value.locations.map((location, index) => <ArticleInfoLocationEditor key={location.id} value={location} index={index} onChange={(next) => updateLocation(index, next)} onRemove={() => onChange({ ...value, locations: value.locations.filter((_, i) => i !== index) })} onOpenMap={() => setMapIndex(index)} />)}
        <Add onClick={() => onChange({ ...value, locations: [...value.locations, { id: randomId() }] })}>Добавить адрес</Add>
      </div> : null}
      {section === "contacts" ? <ArticleContactsBlockEditor value={contacts} onChange={(next) => onChange({ ...value, phones: next.phones, email: next.email, website: next.website, socials: next.socials })} hideAddress /> : null}
      {section === "price" ? <ArticlePriceBlockEditor value={value.price ?? emptyPrice()} onChange={(price) => onChange({ ...value, price })} /> : null}
      {section === "hours" ? <ArticleOpeningHoursBlockEditor value={value.openingHours ?? emptyHours()} onChange={(openingHours) => onChange({ ...value, openingHours })} /> : null}
    </ResponsiveOverlay>

    {/* Карта открывается вместо окна раздела: два модальных слоя друг на друге не работают. */}
    {mapped && mapIndex !== null ? <PlaceMapModal isOpen onClose={() => setMapIndex(null)} initialLat={mapped.coordinates?.latitude} initialLng={mapped.coordinates?.longitude} onConfirm={({ lat, lng }) => { updateLocation(mapIndex, { ...mapped, coordinates: { latitude: lat, longitude: lng }, mapUrl: undefined }); setMapIndex(null); }} /> : null}
  </div>;
}

const SOCIAL_NAMES: Record<SharedContactsData["socials"][number]["kind"], string> = { instagram: "Instagram", telegram: "Telegram", vk: "ВКонтакте", tiktok: "TikTok", youtube: "YouTube", other: "Другая ссылка" };

export function ArticleContactsBlockEditor({ value, onChange, hideAddress = false }: { value: SharedContactsData; onChange: (value: SharedContactsData) => void; hideAddress?: boolean }) {
  const [isMapOpen, setIsMapOpen] = useState(false);
  const errors = contactsDraftFieldErrors(value);
  const error = validationMessage(prepareArticleContactsForSave(value), SharedContactsDataSchema);
  const coordinates = value.coordinates;

  return <div className="space-y-4">
    {!hideAddress && <Field label="Адрес">
      <PlaceSearchInput
        initialValue={value.address ?? ""}
        onInputChange={(address) => onChange({
          ...value,
          address: clean(address),
          mapUrl: undefined,
        })}
        onPlaceSelect={({ placeName, lat, lng, formattedAddr, addressJson }) => onChange({
          ...value,
          address: clean(formatAddressFromGoogleComponents(addressJson, formattedAddr || placeName)),
          coordinates: { latitude: lat, longitude: lng },
          mapUrl: undefined,
        })}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="button" variant="link" className="h-auto gap-1.5 px-0 py-0 text-sm" onClick={() => setIsMapOpen(true)}>
          <MapPin className="h-4 w-4" />
          Указать точку на карте
        </Button>
        {coordinates ? <span className="text-xs text-muted-foreground">Точка на карте выбрана</span> : null}
      </div>
      <p className="text-xs text-muted-foreground">Выберите адрес из подсказок Google. Адрес можно отредактировать или удалить вручную; если нужного адреса нет, укажите точку на карте.</p>
    </Field>}

    {!hideAddress && isMapOpen ? <PlaceMapModal
      isOpen
      onClose={() => setIsMapOpen(false)}
      initialLat={coordinates?.latitude}
      initialLng={coordinates?.longitude}
      onConfirm={({ lat, lng }) => onChange({
        ...value,
        coordinates: { latitude: lat, longitude: lng },
        mapUrl: undefined,
      })}
    /> : null}

    <Field label="Телефоны">
      <div className="space-y-3">
        {value.phones.map((phone, index) => <div className="space-y-2" key={index}>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <InternationalPhoneInput
                id={`article-contact-phone-${index}`}
                value={phone.value}
                aria-invalid={Boolean(errors.phones[index])}
                onChange={(phoneValue) => onChange({
                  ...value,
                  phones: value.phones.map((item, i) => i === index ? { ...item, value: phoneValue } : item),
                })}
              />
            </div>
            <Delete onClick={() => onChange({ ...value, phones: value.phones.filter((_, i) => i !== index) })} label="Удалить телефон" />
          </div>
          <Input
            aria-label={`Что это за номер ${index + 1}`}
            placeholder="Подпись: ресепшен, бронь"
            maxLength={PHONE_LABEL_MAX_LENGTH}
            value={phone.label ?? ""}
            onChange={(e) => onChange({
              ...value,
              phones: value.phones.map((item, i) => i === index ? { ...item, label: clean(e.target.value) } : item),
            })}
          />
          {errors.phones[index] && <p role="alert" className="text-xs text-destructive">{errors.phones[index]}</p>}
        </div>)}
      </div>
      <Add onClick={() => onChange({ ...value, phones: [...value.phones, { value: "" }] })}>Добавить телефон</Add>
    </Field>

    <div className="grid gap-3 sm:grid-cols-2"><Field label="Email"><Input aria-label="Email" aria-invalid={Boolean(errors.email)} type="email" value={value.email ?? ""} onChange={(e) => onChange({ ...value, email: clean(e.target.value) })} />{errors.email && <p role="alert" className="text-xs text-destructive">{errors.email}</p>}</Field><Field label="Сайт"><Input aria-label="Сайт" aria-invalid={Boolean(errors.website)} type="url" value={value.website ?? ""} onChange={(e) => onChange({ ...value, website: clean(e.target.value) })} />{errors.website && <p role="alert" className="text-xs text-destructive">{errors.website}</p>}</Field></div>
    <Field label="Соцсети">
      {value.socials.map((social, index) => {
        const setUrl = (url: string) => onChange({ ...value, socials: value.socials.map((item, i) => i === index ? { kind: socialKindFromUrl(url), url } : item) });
        return <div className="space-y-1" key={index}>
          <div className="flex items-center gap-2">
            <Input type="url" className="min-w-0 flex-1" aria-label={`Ссылка соцсети ${index + 1}`} aria-invalid={Boolean(errors.socials[index])} placeholder="instagram.com/…" value={social.url} onChange={(e) => setUrl(e.target.value)} onBlur={() => social.url !== withHttps(social.url) && setUrl(withHttps(social.url))} />
            <Delete onClick={() => onChange({ ...value, socials: value.socials.filter((_, i) => i !== index) })} label="Удалить ссылку" />
          </div>
          {errors.socials[index] ? <p role="alert" className="text-xs text-destructive">{errors.socials[index]}</p> : social.url.trim() ? <p className="text-xs text-muted-foreground">{SOCIAL_NAMES[social.kind]}</p> : null}
        </div>;
      })}
      <Add onClick={() => onChange({ ...value, socials: [...value.socials, { kind: "instagram", url: "" }] })}>Добавить ссылку</Add>
    </Field>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}

const PRICE_LABELS: Record<SharedPriceData["mode"], string> = { FREE: "Бесплатно", ON_REQUEST: "По запросу", EXACT: "Точная", FROM: "От", RANGE: "Диапазон", NONE: "Не применяется", UNKNOWN: "Не указана" };

export function ArticlePriceBlockEditor({ value, onChange }: { value: SharedPriceData; onChange: (value: SharedPriceData) => void }) {
  const updateAmount = (key: "min" | "max", raw: string) => { const amount = raw === "" ? null : Number(raw); const next = { ...value, [key]: Number.isFinite(amount) ? amount : null }; onChange(next.mode === "EXACT" ? { ...next, min: next.min, max: next.min } : next); };
  return <div className="space-y-4">
    <Field label="Тип цены"><ChoiceSelect title="Тип цены" value={value.mode} onChange={(mode) => onChange(priceForMode(value, mode as SharedPriceData["mode"]))} options={Object.entries(PRICE_LABELS).map(([mode, label]) => ({ value: mode, label }))} /></Field>
    {(value.mode === "EXACT" || value.mode === "FROM" || value.mode === "RANGE") && <div className="grid gap-3 sm:grid-cols-2"><Field label={value.mode === "RANGE" ? "От" : "Сумма"}><Money currency={value.currency}><Input className="pr-11" aria-label={value.mode === "RANGE" ? "Цена от" : "Сумма"} type="number" min="0" value={value.min ?? ""} onChange={(e) => updateAmount("min", e.target.value)} /></Money></Field>{value.mode === "RANGE" && <Field label="До"><Money currency={value.currency}><Input className="pr-11" aria-label="Цена до" type="number" min="0" value={value.max ?? ""} onChange={(e) => updateAmount("max", e.target.value)} /></Money></Field>}</div>}
    <Field label="Варианты">
      {value.items.map((item, index) => <div className="flex items-center gap-2" key={item.id}><Input className="min-w-0 flex-1" aria-label={`Название варианта ${index + 1}`} placeholder="Детский билет" value={item.label} onChange={(e) => onChange({ ...value, items: value.items.map((row, i) => i === index ? { ...row, label: e.target.value } : row) })} /><Money currency={value.currency} className="w-28 shrink-0"><Input className="pr-11" aria-label={`Цена варианта ${index + 1}`} placeholder="15" value={item.price} onChange={(e) => onChange({ ...value, items: value.items.map((row, i) => i === index ? { ...row, price: e.target.value } : row) })} /></Money><Delete label="Удалить вариант" onClick={() => onChange({ ...value, items: value.items.filter((_, i) => i !== index) })} /></div>)}
      <Add onClick={() => onChange({ ...value, items: [...value.items, { id: randomId(), label: "", price: "", unit: value.currency }] })}>Добавить вариант</Add>
    </Field>
    <Field label="Примечание"><Textarea aria-label="Примечание к стоимости" value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
    {validationMessage(value, SharedPriceDataSchema) && <p role="alert" className="text-xs text-destructive">Проверьте суммы и заполнение вариантов стоимости.</p>}
  </div>;
}

export function ArticleOpeningHoursBlockEditor({ value, onChange }: { value: SharedOpeningHoursData; onChange: (value: SharedOpeningHoursData) => void }) {
  return <div className="space-y-4"><OpeningHoursEditor value={{ mode: value.mode, timezone: value.timezone, note: value.note, rules: value.rules }} onChange={(next) => onChange({ ...value, ...next })} timezone={value.timezone} />
    <Field label="Исключения"><p className="text-xs text-muted-foreground">Закрытая дата, круглосуточная работа или особые интервалы.</p>{value.exceptions.map((exception, index) => <div className="space-y-2 rounded-md border p-3" key={`${index}`}><div className="flex items-start gap-2"><DateField aria-label={`Дата исключения ${index + 1}`} value={exception.date} onChange={(date) => onChange({ ...value, exceptions: value.exceptions.map((item, i) => i === index ? { ...item, date } : item) })} /><Delete label="Удалить исключение" onClick={() => onChange({ ...value, exceptions: value.exceptions.filter((_, i) => i !== index) })} /></div><ChoiceSelect title="Режим даты" value={exception.isClosed ? "closed" : exception.allDay ? "allDay" : "interval"} onChange={(kind) => onChange({ ...value, exceptions: value.exceptions.map((item, i) => i !== index ? item : kind === "closed" ? { ...item, isClosed: true, allDay: false, intervals: [] } : kind === "allDay" ? { ...item, isClosed: false, allDay: true, intervals: [] } : { ...item, isClosed: false, allDay: false, intervals: item.intervals.length ? item.intervals : [{ startTime: "09:00", endTime: "18:00" }] }) })} options={[{ value: "closed", label: "Закрыто" }, { value: "allDay", label: "Круглосуточно" }, { value: "interval", label: "Особые часы" }]} />{!exception.isClosed && !exception.allDay && <div className="space-y-2">{exception.intervals.map((interval, intervalIndex) => <div className="flex items-center gap-2" key={intervalIndex}><Input type="time" aria-label={`Начало особого интервала ${intervalIndex + 1}`} value={interval.startTime} onChange={(e) => onChange(updateExceptionInterval(value, index, intervalIndex, { startTime: e.target.value }))} /><Input type="time" aria-label={`Конец особого интервала ${intervalIndex + 1}`} value={interval.endTime} onChange={(e) => onChange(updateExceptionInterval(value, index, intervalIndex, { endTime: e.target.value }))} /><Delete label="Удалить особый интервал" onClick={() => onChange(removeExceptionInterval(value, index, intervalIndex))} /></div>)}<Add onClick={() => onChange(addExceptionInterval(value, index))}>Добавить интервал</Add></div>}<Input aria-label="Примечание к особой дате" placeholder="Примечание" value={exception.note ?? ""} onChange={(e) => onChange({ ...value, exceptions: value.exceptions.map((item, i) => i === index ? { ...item, note: clean(e.target.value) } : item) })} /></div>)}<Add onClick={() => onChange({ ...value, exceptions: [...value.exceptions, { date: "", isClosed: true, allDay: false, intervals: [] }] })}>Добавить особую дату</Add></Field>
    {validationMessage(value, SharedOpeningHoursDataSchema) && <p role="alert" className="text-xs text-destructive">Проверьте даты и часы работы.</p>}
  </div>;
}

function Money({ currency, className, children }: { currency: string; className?: string; children: React.ReactNode }) {
  return <div className={cn("relative", className)}>
    {children}
    <span aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-base text-muted-foreground">{renderCurrencyText(normalizeUiCurrencyText(currency), { iconSize: "text" })}</span>
  </div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="flex flex-col gap-1.5"><Label>{label}</Label>{children}</div>; }
function Add({ onClick, children }: { onClick: () => void; children: React.ReactNode }) { return <Button type="button" size="sm" variant="outline" className="gap-1.5 self-start" onClick={onClick}><Plus className="h-4 w-4" />{children}</Button>; }
function Delete({ onClick, label }: { onClick: () => void; label: string }) { return <Button type="button" size="icon" variant="ghost" aria-label={label} onClick={onClick}><Trash2 className="h-4 w-4" /></Button>; }
