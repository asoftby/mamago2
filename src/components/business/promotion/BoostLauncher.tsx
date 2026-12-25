"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Price } from "@/components/ui/Price";
import { EventRow } from "@/components/events/EventRow";
import { BoltIcon } from "@/components/icons/solar";
import { PublicationBoostActiveButton } from "@/components/business/shared/PublicationBoostActiveUi";
import { clearStatisticsCache } from "@/lib/business/statisticsCache";
import { boostPrice, type BoostOptionId } from "@/lib/billing/boostOptions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getBoostDialogStateAction } from "@/app/business/(protected)/boost/actions";
import { purchaseEventBoostAction } from "@/app/business/(protected)/events/[id]/boost/actions";
import { purchaseOfferBoostAction } from "@/app/business/(protected)/offers/[id]/boost/actions";

type DialogData = Extract<Awaited<ReturnType<typeof getBoostDialogStateAction>>, { ok: true }>["data"];
type BoostTarget = { id: string; publicationType: "EVENT" | "OFFER" };

const ALL = "*";
const days = (n: number) => (n === 1 ? "1 день" : n < 5 ? `${n} дня` : `${n} дней`);
const keyOf = (item: BoostTarget) => `${item.publicationType}:${item.id}`;
const PRIMARY = "flex h-12 w-full items-center justify-center rounded-full bg-brand text-[16px] font-semibold text-white disabled:opacity-50";

export function BoostLauncher({
  target,
  children,
  className,
  disabled = false,
}: {
  target?: BoostTarget;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={cn(className, "disabled:cursor-not-allowed disabled:bg-[#ECE6DD] disabled:text-[#8B837A] disabled:shadow-none disabled:hover:bg-[#ECE6DD]")}
      >
        {children}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Продвижение</DialogTitle>
            <DialogDescription className="sr-only">Платное поднятие публикации в каталоге</DialogDescription>
          </DialogHeader>
          {open ? <BoostPanel target={target} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Покупка продвижения: одно и то же в окне, внутри статистики и на странице «Продвижение». */
export function BoostPanel({ target, onBought }: { target?: BoostTarget; onBought?: () => void }) {
  const router = useRouter();
  const [data, setData] = useState<DialogData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [optionId, setOptionId] = useState<BoostOptionId | null>(null);
  // null — ещё не меняли: отмечена область самой публикации.
  const [chosen, setChosen] = useState<string[] | null>(null);
  // Один ключ на одну покупку: повтор после обрыва связи не спишет деньги дважды.
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    void getBoostDialogStateAction()
      .then((result) => (result.ok ? setData(result.data) : setError(result.error)))
      .catch(() => setError("Не удалось загрузить. Попробуйте снова."));
  }, []);

  if (error) return <p className="rounded-[18px] bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>;
  if (!data) return <p className="py-5 text-sm text-[#6F675F]" role="status">Загрузка…</p>;

  const list = target
    ? data.publications.filter((item) => keyOf(item) === keyOf(target))
    : data.publications.filter((item) => !item.endsAt || keyOf(item) === picked);
  const publication = list.find((item) => keyOf(item) === picked) ?? list[0];
  const message = (text: string) => <p className="px-2 py-8 text-center text-[16px] text-[#141210]">{text}</p>;

  if (!publication) return message("Нет активных публикаций для продвижения");
  const active = publication.endsAt;
  if (!active && !data.options.length) return message("Продвижение пока недоступно");
  if (!active && !data.allowed) return message("Продвигать могут владелец и менеджер бизнеса");

  const option = data.options.find((item) => item.id === optionId) ?? data.options[0];
  const regions = chosen ?? (publication.regionId ? [publication.regionId] : []);
  const total = option ? boostPrice(option.price, regions) : 0;
  const enough = data.balance >= total;
  const change = (apply: () => void) => { apply(); setRequestKey(crypto.randomUUID()); };

  function buy() {
    const item = publication!;
    const chosenOption = option!.id;
    const request = { optionId: chosenOption, requestKey, targetRegionIds: regions };
    startTransition(async () => {
      try {
        const result = item.publicationType === "EVENT"
          ? await purchaseEventBoostAction({ activityId: item.id, ...request })
          : await purchaseOfferBoostAction({ offerId: item.id, ...request });
        if (!result.ok) {
          setRequestKey(crypto.randomUUID());
          toast.error(result.error);
          return;
        }
        clearStatisticsCache();
        // Кнопка сразу становится таймером; срок окончания присылает сервер.
        setPicked(keyOf(item));
        setData((prev) => prev && {
          ...prev,
          balance: prev.balance - total,
          publications: prev.publications.map((p) => (keyOf(p) === keyOf(item) ? { ...p, endsAt: result.endsAt } : p)),
        });
        toast.success("Продвижение включено");
        onBought?.();
        router.refresh();
      } catch {
        toast.error("Не удалось включить продвижение. Попробуйте ещё раз.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Публикация" className="max-h-72 space-y-2 overflow-y-auto">
        {list.map((item) => (
          <div
            key={keyOf(item)}
            role="radio"
            tabIndex={0}
            aria-checked={item === publication}
            onClick={() => change(() => { setPicked(keyOf(item)); setChosen(null); })}
            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.currentTarget.click(); } }}
            className={cn("cursor-pointer rounded-[20px] border-2 bg-white px-2", item === publication && list.length > 1 ? "border-brand" : "border-transparent")}
          >
            <EventRow
              id={item.id}
              title={item.title}
              headingLevel="span"
              imageUrl={item.imageUrl}
              categoryLabel={item.categoryLabel}
              metaLabel={item.metaLabel}
            />
          </div>
        ))}
      </div>

      {active ? (
        <PublicationBoostActiveButton endsAt={active} className="min-h-14 w-full flex-none rounded-full sm:w-full" />
      ) : (
      <>
      <div role="radiogroup" aria-label="Срок" className="grid grid-cols-3 gap-2">
        {data.options.map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={item.id === option!.id}
            onClick={() => change(() => setOptionId(item.id))}
            className={cn("rounded-[18px] border-2 py-3 text-center", item.id === option!.id ? "border-brand bg-white" : "border-transparent bg-[#F6F1E9]")}
          >
            <span className="block text-[13px] text-[#6F675F]">{days(item.durationDays)}</span>
            <span className="block text-[18px] font-semibold text-[#141210]"><Price value={boostPrice(item.price, regions)} /></span>
          </button>
        ))}
      </div>

      <div role="group" aria-label="Где показывать">
        <p className="mb-2 px-1 text-[15px] font-semibold text-[#141210]">Где показывать</p>
        <div className="flex flex-wrap gap-2">
          {[{ id: ALL, label: "Вся Беларусь" }, ...data.regions].map((item) => {
            const on = regions.includes(item.id);
            const rest = regions.filter((id) => id !== ALL && id !== item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={on}
                onClick={() => change(() => setChosen(item.id === ALL ? [ALL] : on ? rest : [...rest, item.id]))}
                className={cn("h-10 rounded-full border-2 px-4 text-[14px] font-medium text-[#141210]", on ? "border-brand bg-white" : "border-transparent bg-[#F6F1E9]")}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-center text-[13px] text-[#6F675F]">На рекламном балансе <Price value={data.balance} iconSize="storyPrice" /></p>

      {!regions.length ? (
        <button type="button" disabled className={PRIMARY}>Выберите, где показывать</button>
      ) : enough ? (
        <button type="button" disabled={pending} onClick={buy} className={cn(PRIMARY, "gap-2")}>
          {pending ? null : <BoltIcon className="h-5 w-5 animate-mg-bolt motion-reduce:animate-none" />}
          {pending ? "Включаем…" : <span>Продвинуть за <Price value={total} /></span>}
        </button>
      ) : (
        <Link href="/business/billing/deposit" className={PRIMARY}>Пополнить баланс</Link>
      )}
      </>
      )}
    </div>
  );
}
