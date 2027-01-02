"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { money } from "../../lib/money";
import { CakeIcon, ChevronRightIcon, GiftIcon, PlusIcon } from "@/components/icons/solar";
import { formatYearsRu } from "../../lib/partyChildUtils";
import { loadProfileChildren } from "../../lib/profileChildrenRequest";
import { exactProfileChildToParty, profileChildCanApplyDirectly, type ProfileChildPayload } from "../../lib/profileChildSelection";
import { upcomingBirthday } from "../../lib/upcomingBirthday";
import type { BirthdayCatalogItem } from "../../lib/realCatalog";
import type { PartyForChild } from "../../types/builder";

const IN_MONTH = ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"];
const MAX_PACKAGES = 3;

type Scenario = {
  id: string; childName: string | null; dateISO: string | null; status: string;
  offers: string[]; continueHref: string | null;
};

function ScenarioList({ parties, onNew }: { parties: Scenario[]; onNew: () => void }) {
  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-4">
      <h1 className="m-0 t-page text-[#141210]">Ваши праздники</h1>
      {parties.map((party) => {
        const page = "/me/birthdays/" + encodeURIComponent(party.id);
        return (
          <section key={party.id} className="flex flex-col gap-2.5 rounded-[24px] bg-[#F6F1E9] p-[18px]">
            <Link href={page} className="flex items-baseline justify-between gap-3 !text-[#141210] !no-underline">
              <h2 className="m-0 t-section">Праздник {party.childName || "ребёнка"}</h2>
              <span className="shrink-0 text-sm text-[#5C544B]">
                {party.dateISO ? new Date(party.dateISO + "T12:00:00Z").toLocaleDateString("ru-RU", {
                  day: "numeric", month: "long", timeZone: "UTC",
                }) : "Дата не выбрана"}
              </span>
            </Link>
            {party.offers.map((title, index) => (
              <div key={index} className="rounded-2xl bg-white px-3.5 py-3">
                <p className="m-0 line-clamp-2 text-base font-semibold text-[#141210]">{title}</p>
                {party.status === "DRAFT" ? <p className="m-0 text-sm text-[#6F675F]">Заявка не отправлена</p> : null}
              </div>
            ))}
            <Link href={party.continueHref ?? page}
              className={"flex h-12 items-center justify-center rounded-full text-base font-semibold !no-underline " +
                (party.continueHref ? "bg-primary !text-white" : "bg-white !text-[#141210]")}>
              {party.continueHref ? "Продолжить" : "Открыть"}
            </Link>
          </section>
        );
      })}
      <button type="button" onClick={onNew} className="flex min-h-[68px] items-center gap-4 text-left text-[17px] font-semibold text-[#141210]">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-[#EF8759] bg-[#FFF6F1] text-[#EF8759]">
          <PlusIcon aria-hidden className="size-6" />
        </span>
        Новый сценарий
      </button>
    </div>
  );
}

function priceLabel(offer: BirthdayCatalogItem) {
  if (offer.priceFrom == null) return "По запросу";
  return offer.priceFrom === 0 ? "Бесплатно" : `от ${offer.priceFrom.toLocaleString("ru-RU")} ${offer.currency}`;
}

/** Первый экран конструктора: чей праздник, собрать самим или взять готовый пакет. */
export function StepStart({ accountId, packages, onStart, onPickPackage }: {
  accountId: string | null;
  /** Опубликованные пакеты из того же каталога, что и подбор. */
  packages: BirthdayCatalogItem[];
  /** child — только если дата рождения известна полностью, иначе спросит шаг «Для кого». */
  onStart: (child: PartyForChild | null) => void;
  onPickPackage: (offer: BirthdayCatalogItem, child: PartyForChild | null) => void;
}) {
  const [loaded, setLoaded] = useState<{ account: string; children: ProfileChildPayload[] } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    void loadProfileChildren(accountId).then((result) => {
      if (active) setLoaded({ account: accountId, children: result.children });
    });
    return () => { active = false; };
  }, [accountId]);

  // Scenarios first: a parent who has some continues one instead of starting over.
  const [scenarios, setScenarios] = useState<{ account: string; parties: Scenario[] } | null>(null);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    void fetch("/api/parent/parties/saved-offers", { cache: "no-store", credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() as Promise<{ parties?: Scenario[] }> : null))
      .then((data) => { if (active && data?.parties) setScenarios({ account: accountId, parties: data.parties }); })
      .catch(() => { /* Without the list the builder starts as usual. */ });
    return () => { active = false; };
  }, [accountId]);

  const parties = accountId && scenarios?.account === accountId ? scenarios.parties : [];
  const children = accountId && loaded?.account === accountId ? loaded.children : [];
  const child = children.find((item) => item.id === picked) ?? children[0] ?? null;
  const birthday = child ? upcomingBirthday(child.birthDate) : null;
  const party = child && profileChildCanApplyDirectly(child) ? exactProfileChildToParty(child) : null;
  const sets = packages.slice(0, MAX_PACKAGES);

  if (parties.length > 0 && !fresh) {
    return <ScenarioList parties={parties} onNew={() => setFresh(true)} />;
  }

  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-5">
      <h1 className="m-0 t-page text-[#141210]">Праздник</h1>
      {children.length > 1 && (
        <div role="group" aria-label="Чей праздник" className="flex gap-2 overflow-x-auto">
          {children.map((item) => (
            <button key={item.id} type="button" aria-pressed={item.id === child?.id} onClick={() => setPicked(item.id)}
              className={"h-11 shrink-0 rounded-full px-5 text-sm font-medium " + (item.id === child?.id ? "bg-primary text-white" : "bg-[#F6F1E9] text-[#141210]")}>
              {item.name || "Ребёнок"}
            </button>
          ))}
        </div>
      )}
      <section className="flex flex-col gap-4 rounded-[24px] bg-[#FFE8DC] p-5">
        <div className="flex items-center gap-3 text-[#A84A22]">
          <CakeIcon aria-hidden className="size-8 shrink-0" />
          <div>
            <p className="m-0 t-section">{child && birthday ? `${child.name || "Ребёнок"}: ${formatYearsRu(birthday.turns)}` : "День рождения"}</p>
            <p className="m-0 text-sm">{birthday ? `Праздник в ${IN_MONTH[birthday.month]}` : "Дата, площадка, программа и торт в одной заявке"}</p>
          </div>
        </div>
        <button type="button" onClick={() => onStart(party)} className="h-12 w-full rounded-full bg-primary text-base font-semibold text-white">
          Собрать праздник
        </button>
      </section>
      {sets.length > 0 && (
        <section>
          <h2 className="t-section text-[#141210]">Или взять готовый</h2>
          <ul className="divide-y divide-[#EFE9DF]">
            {sets.map((offer) => (
              <li key={offer.id}>
                <button type="button" onClick={() => onPickPackage(offer, party)} className="flex w-full items-center gap-3 py-3 text-left">
                  <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#F6F1E9] text-[#A84A22]">
                    {offer.coverImage
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={offer.coverImage} alt="" className="size-full object-cover" />
                      : <GiftIcon aria-hidden className="size-6" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block line-clamp-2 text-base font-semibold text-[#141210]">{offer.title}</span>
                    <span className="block truncate text-sm text-[#6F675F]">{offer.placeTitle}</span>
                  </span>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-[#141210]">{money(priceLabel(offer))}</span>
                  <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-[#6F675F]" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
