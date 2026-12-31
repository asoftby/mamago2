"use client";

import { PartyPackageBrief } from "@/components/birthday/PartyPackageBrief";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircleIcon, CheckIcon, TuningIcon } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { FilterButton } from "@/components/shared/ListFilter";
import {
  INBOX_KINDS, INBOX_TABS, NEXT_ACTION_LABEL, archiveLabel,
  parseInboxKind, parseInboxTab,
  type InboxItem, type InboxResponse,
} from "@/lib/business/bookingsInbox";
import { cn } from "@/lib/utils";
import { BookingRow } from "../BookingRow";
import { requestBookingsBadgeRefresh } from "../bookingsBadgeEvents";
import { StandardBookingDetails } from "./StandardBookingDetails";
import { PartyConfirmOverlay } from "./PartyConfirmOverlay";
import { PartyClientContacts } from "./PartyClientContacts";
import { PartyClientChat } from "./PartyClientChat";
import {
  PartyCancelOverlay, PartyReplyOverlay, PartyResolveOverlay, VisitOutcomeOverlay,
} from "./InboxActionOverlays";
import { formatInboxAutoCancel, formatInboxDate, formatInboxDateTime, formatInboxDay } from "./inboxFormat";

const isPast = (iso: string) => new Date(iso).getTime() <= Date.now();

type LoadState = "loading" | "ready" | "error";

export function BookingsInbox() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = parseInboxTab(searchParams.get("tab"));
  const kind = parseInboxKind(searchParams.get("kind"));

  const [response, setResponse] = useState<{ query: string; result: InboxResponse } | null>(null);
  const requestId = searchParams.get("request")?.slice(0, 128) ?? "";
  const query = tab + ":" + kind + ":" + requestId;
  const data = response?.query === query ? response.result : null;
  const [kindOpen, setKindOpen] = useState(false);
  const [standardId, setStandardId] = useState<string | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [reply, setReply] = useState<InboxItem | null>(null);
  const [confirm, setConfirm] = useState<InboxItem | null>(null);
  const [resolve, setResolve] = useState<InboxItem | null>(null);
  const [outcome, setOutcome] = useState<InboxItem | null>(null);
  const [cancel, setCancel] = useState<InboxItem | null>(null);
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const res = await fetch(`/api/business/bookings/inbox?tab=${tab}&kind=${kind}${requestId ? "&request=" + encodeURIComponent(requestId) : ""}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as InboxResponse;
      if (seq !== requestSeq.current) return; // устаревший ответ после смены вкладки
      setResponse({ query, result: json });
      setState("ready");
    } catch {
      if (seq === requestSeq.current) setState("error");
    }
  }, [tab, kind, requestId, query]);

  useEffect(() => {
    setState("loading");
    void load();
  }, [load]);

  const afterAction = useCallback(() => {
    void load();
    requestBookingsBadgeRefresh();
  }, [load]);

  const navigate = (next: { tab?: string; kind?: string }) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("request");
    params.set("tab", next.tab ?? tab);
    params.set("kind", next.kind ?? kind);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const items = data?.items ?? [];
  const waiting = items.filter((i) => i.urgency === "CUSTOMER_WAITING");
  const housekeeping = items.filter((i) => i.urgency === "HOUSEKEEPING");

  return (
    <div className="space-y-4" data-testid="bookings-inbox">
      {requestId ? <p className="text-sm text-muted-foreground">Заявка по прямой ссылке. <Button variant="link" className="min-h-11 px-1" onClick={() => navigate({})}>Все заявки</Button></p> : null}
      <div className="flex items-center gap-2 pt-0.5">
        <div role="tablist" aria-label="Раздел заявок" className="-ml-4 flex min-w-0 flex-1 gap-2 overflow-x-auto pl-4 [scrollbar-width:none] sm:ml-0 sm:pl-0">
          {INBOX_TABS.map((t) => {
            const active = t.tab === tab;
            const count = data?.counts[t.bucket];
            const badge = t.tab === "action" ? data?.actionGroups.customerWaiting : undefined;
            return (
              <button
                key={t.tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => navigate({ tab: t.tab })}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold",
                  active ? "bg-[#0369A1] text-white" : "bg-[#F6F1E9] text-[#141210]",
                )}
              >
                {t.label}
                {count ? (
                  <span className={cn("text-sm", badge
                    ? "rounded-full bg-[#C2410C] px-2 leading-5 text-white ring-1 ring-white"
                    : "opacity-60")}>
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <FilterButton label={kind === "all" ? "Тип заявок" : "Тип заявок, выбран отбор"} active={kind !== "all"}
          onClick={() => setKindOpen(true)} icon={TuningIcon} dotClassName="bg-[#0369A1]" />
        <ResponsiveOverlay open={kindOpen} onOpenChange={setKindOpen} a11yTitle="Тип заявок" title="Тип заявок" heightMode="content">
          <div className="p-2 pb-[max(env(safe-area-inset-bottom),12px)]">
            {INBOX_KINDS.map((k) => (
              <button key={k.kind} type="button" aria-pressed={k.kind === kind}
                onClick={() => { setKindOpen(false); navigate({ kind: k.kind }); }}
                className="flex h-14 w-full items-center justify-between rounded-2xl px-4 text-left text-base font-semibold text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]">
                {k.kind === "all" ? "Все заявки" : k.label}
                {k.kind === kind ? <CheckIcon className="h-6 w-6 text-[#0369A1]" /> : null}
              </button>
            ))}
          </div>
        </ResponsiveOverlay>
      </div>

      {state === "loading" ? <InboxSkeleton /> : null}
      {state === "error" ? (
        <div role="alert" className="py-6 text-center text-sm text-[#9B1C31]">
          Не удалось загрузить заявки.{" "}
          <button type="button" className="font-semibold underline" onClick={() => { setState("loading"); void load(); }}>
            Повторить
          </button>
        </div>
      ) : null}

      {data && state === "ready" ? (
        items.length === 0 ? (
          <EmptyInbox tab={tab} data={data} />
        ) : tab === "action" && !requestId ? (
          <div className="space-y-6">
            {waiting.length > 0 ? (
              <InboxSection title="Клиент ждёт" count={waiting.length}>
                {waiting.map((item) => (
                  <InboxCard key={item.id} item={item} onReply={setReply} onResolve={setResolve} onOutcome={setOutcome} onStandard={setStandardId} onConfirm={setConfirm} onCancel={setCancel} />
                ))}
              </InboxSection>
            ) : null}
            {housekeeping.length > 0 ? (
              <InboxSection title="Закройте прошедшие" count={housekeeping.length} muted>
                {housekeeping.map((item) => (
                  <InboxCard key={item.id} item={item} onReply={setReply} onResolve={setResolve} onOutcome={setOutcome} onStandard={setStandardId} onConfirm={setConfirm} onCancel={setCancel} />
                ))}
              </InboxSection>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-[#ECE6DD]">
            {items.map((item) => (
              <li key={item.id}>
                <InboxCard item={item} onReply={setReply} onResolve={setResolve} onOutcome={setOutcome} onStandard={setStandardId} onConfirm={setConfirm} onCancel={setCancel} />
              </li>
            ))}
          </ul>
        )
      ) : null}

      {data?.hasMore && state === "ready" ? (
        <p className="text-center text-sm text-[#6F675F]">Показаны первые {items.length} заявок.</p>
      ) : null}

      <StandardBookingDetails id={standardId} onClose={() => setStandardId(null)} onDone={afterAction} />
      <PartyConfirmOverlay item={confirm} onClose={() => setConfirm(null)} onDone={afterAction} />
      <PartyReplyOverlay item={reply} onClose={() => setReply(null)} onDone={afterAction} />
      <PartyResolveOverlay item={resolve} onClose={() => setResolve(null)} onDone={afterAction} />
      <PartyCancelOverlay item={cancel} onClose={() => setCancel(null)} onDone={afterAction} />
      <VisitOutcomeOverlay item={outcome} onClose={() => setOutcome(null)} onDone={afterAction} />
    </div>
  );
}

function InboxSection({ title, count, muted, children }: { title: string; count: number; muted?: boolean; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className={cn("flex items-baseline gap-2 text-base font-semibold", muted ? "text-[#6F675F]" : "text-[#141210]")}>
        {title}
        <span className="text-sm font-medium text-[#6F675F]">{count}</span>
      </h2>
      <ul className="divide-y divide-[#ECE6DD]">
        {Array.isArray(children)
          ? children.map((child, i) => <li key={i}>{child}</li>)
          : <li>{children}</li>}
      </ul>
    </section>
  );
}

function canStartPartyChat(item: InboxItem): boolean {
  return (item.status === "NEW" || item.status === "CONFIRMED") &&
    ["SENT", "QUOTED", "AWAITING_RECONFIRM", "CONFIRMED"].includes(item.partyStage ?? "");
}

function InboxCard({
  item, onReply, onResolve, onOutcome, onStandard, onConfirm, onCancel,
}: {
  item: InboxItem;
  onReply: (item: InboxItem) => void;
  onResolve: (item: InboxItem) => void;
  onOutcome: (item: InboxItem) => void;
  onStandard: (id: string) => void;
  onConfirm: (item: InboxItem) => void;
  onCancel: (item: InboxItem) => void;
}) {
  const isParty = item.kind === "PARTY";
  const deadline = formatInboxDateTime(item.deadline);
  const action = item.nextAction;
  // Обещаем автоотмену только если срок сохранён на сервере (его проверяет cron) и ещё не прошёл.
  const autoCancelAt = formatInboxAutoCancel(item.responseDueAt);
  const overdue = (action === "RESPOND" || action === "RECONFIRM") && Boolean(item.deadline) && isPast(item.deadline!);
  const hint =
    item.bucket === "ARCHIVE"
      ? archiveLabel(item)
      : overdue
        ? action === "RESPOND" ? "Срок ответа истёк" : "Срок подтверждения истёк"
      : action === "WAIT_CUSTOMER" && deadline
        ? `Ждём ответ клиента до ${deadline}`
        : action === "EXTEND_OR_CLOSE"
          ? "Срок предложения истёк — продлите или закройте"
          : !isParty && action === "RESPOND" && item.responseDueAt && autoCancelAt
            ? `Ответьте до ${autoCancelAt}, иначе заявка отменится`
          : (action === "RESPOND" || action === "RECONFIRM") && deadline
            ? action === "RESPOND" ? `Ответьте до ${deadline}` : `${NEXT_ACTION_LABEL[action]} до ${deadline}`
            : NEXT_ACTION_LABEL[action];

  const button = "h-11 w-full rounded-full";
  let primary: React.ReactNode = null;
  if (isParty && action === "RESPOND") {
    primary = <Button variant="business" className={button} onClick={() => onReply(item)}>Ответить</Button>;
  } else if (isParty && action === "RECONFIRM") {
    primary = (
      <div className="flex w-full flex-col gap-2">
        <Button variant="business" className={button} onClick={() => onConfirm(item)}>Подтвердить заказ</Button>
        <Button variant="ghost" className={cn(button, "bg-[#F6F1E9]")} onClick={() => onReply(item)}>
          Предложить другие условия
        </Button>
      </div>
    );
  } else if (isParty && action === "EXTEND_OR_CLOSE") {
    primary = <Button variant="business" className={button} onClick={() => onResolve(item)}>Продлить или закрыть</Button>;
  } else if (isParty && action === "VIEW_UPCOMING") {
    primary = <Button variant="ghost" className={cn(button, "bg-[#F6F1E9] text-[#9B1C31]")} onClick={() => onCancel(item)}>Отменить бронь</Button>;
  } else if (!isParty && action === "CLOSE_VISIT") {
    primary = <Button variant="business" className={button} onClick={() => onOutcome(item)}>Отметить итог</Button>;
  }

  // Обычная заявка открывается нажатием на всю строку.
  const openable = !isParty;
  const title = item.title ?? (isParty ? "Заявка на праздник" : "Заявка");
  const day = formatInboxDay(item.requestedDate ?? item.serviceEndsAt);
  const details = [
    isParty ? "Праздник" : null,
    item.requestedTime,
    item.participantsSummary,
    item.source === "MANUAL" ? "добавлено вручную" : null,
  ].filter(Boolean).join(" · ");
  const urgent = item.urgency === "CUSTOMER_WAITING";
  return (
    <BookingRow
      data-testid="inbox-card" data-kind={item.kind} data-action={action}
      tile={{ main: day?.day ?? "—", sub: day?.month ?? "дата" }}
      title={title}
      details={details || undefined}
      tone={urgent ? "alert" : "muted"}
      hint={<>{hint}{item.participantsAgeMismatch ? <span className="block text-[#9B1C31]">Возраст вне диапазона события</span> : null}</>}
      onOpen={openable ? () => onStandard(item.id) : undefined}
    >
      {primary ? <div className="relative z-10 mt-3">{primary}</div> : null}
      {item.packageScope ? <div className="mt-3"><PartyPackageBrief scope={item.packageScope} /></div> : null}
      {item.partyWishes && !item.packageScope ? (
        <p className="mt-3 whitespace-pre-line break-words text-sm text-[#5C544B]">Пожелания: {item.partyWishes}</p>
      ) : null}
      {isParty && item.status === "CONFIRMED" && item.partyStage === "CONFIRMED" ? (
        <div className="mt-3"><PartyClientContacts requestId={item.id} /></div>
      ) : null}
      {isParty && (item.directThreadId || canStartPartyChat(item)) ? (
        <div className="mt-3"><PartyClientChat requestId={item.id} threadId={item.directThreadId ?? null} /></div>
      ) : null}
    </BookingRow>
  );
}

function EmptyInbox({ tab, data }: { tab: string; data: InboxResponse }) {
  if (tab !== "action") {
    return <p className="py-10 text-center text-sm text-[#6F675F]">В этом разделе пока пусто</p>;
  }
  return (
    <div className="py-8 text-center" data-testid="inbox-empty">
      <CheckCircleIcon className="mx-auto h-10 w-10 text-[#1E7A46]" />
      <h2 className="t-section mt-3 text-[#141210]">Всё обработано</h2>
      <p className="mt-1 text-sm text-[#6F675F]">Новых заявок, требующих ответа, нет.</p>
      {data.nearestUpcoming.length > 0 ? (
        <div className="mt-6 text-left">
          <h3 className="text-sm font-semibold text-[#3A342E]">Ближайшие</h3>
          <ul className="mt-2 divide-y divide-[#ECE6DD] rounded-[24px] bg-[#F6F1E9]">
            {data.nearestUpcoming.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 truncate font-medium text-[#141210]">{u.title ?? (u.kind === "PARTY" ? "Праздник" : "Запись")}</span>
                <span className="shrink-0 text-[#6F675F]">{formatInboxDate(u.serviceEndsAt) ?? "—"}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function InboxSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-[24px] bg-[#F6F1E9]" />)}
    </div>
  );
}
