"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { ArrowLeftIcon, ChevronRightIcon } from "@/components/icons/solar";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { changeSession, loadEventRoster, type SessionChangeState } from "@/app/business/(protected)/events/rosterActions";
import { pluralize } from "@/lib/formatters/pluralize";
import type { EventRoster } from "@/server/services/business/eventRoster.service";

/** Та же карточка заявки, что в «Записях и заказах»; грузится при первом открытии. */
const BookingScreen = dynamic(
  () => import("@/components/business/bookings/inbox/StandardBookingDetails").then((m) => m.StandardBookingDetails),
  { loading: () => <p className="p-5 text-sm text-[#6F675F]">Загружаем заявку…</p> },
);

type Props = {
  /** Перенос сеанса или смена статуса заявки: родителю пора обновить свои числа. */
  onChanged?: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activityId: string;
  title: string;
  subtitle?: ReactNode;
  /** Какой сеанс показать сначала; без них — ближайший. */
  sessionId?: string | null;
  date?: string;
};
/** version меняется при повторной загрузке того же сеанса. */
type Query = { sessionId?: string; date?: string; page: number; version: number };
type Session = Extract<EventRoster, { session: unknown }>["session"] & object;

const when = (iso: string) => new Date(iso).toLocaleString("ru-RU", { timeZone: "Europe/Minsk", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
/** «1 из 15 ребёнок», «3 из 15 детей»; без лимита — обычное склонение. */
function people(count: number, limit: number | null, kind: "adults" | "children") {
  if (limit === null) {
    return pluralize(count, kind === "adults" ? ["взрослый", "взрослых", "взрослых"] : ["ребёнок", "ребёнка", "детей"]);
  }
  const one = count % 10 === 1 && count % 100 !== 11;
  return `${count} из ${limit} ${kind === "adults" ? (one ? "взрослый" : "взрослых") : one ? "ребёнок" : "детей"}`;
}
/** Заполненность группы. */
function filled({ adults, children, limits }: { adults: number; children: number; limits: Session["limits"] }) {
  const line = `${people(adults, limits.adults, "adults")} · ${people(children, limits.children, "children")}`;
  return limits.total === null ? line : `${adults + children} из ${limits.total} мест · ${line}`;
}
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]";
const CARD = "rounded-[22px] bg-white px-5";
const PRIMARY = `h-14 w-full rounded-full bg-[#0369A1] text-[16px] font-semibold text-white disabled:opacity-50 ${FOCUS}`;

/** Одна запись: кто, сколько человек и ждёт ли подтверждения. */
function Booking({ row, detail, onOpen }: { row: Session["rows"][number]; detail: string; onOpen: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onOpen(row.id)} className={`flex w-full items-center gap-3 py-3 text-left ${FOCUS}`}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold text-[#141210]">{row.name}</span>
        <span className="block text-[13px] text-[#6F675F]">{detail}{row.manual ? " · вручную" : ""}</span>
        {row.childLabels.length > 0 && <span className="block text-[13px] text-[#6F675F]">{row.childLabels.join(", ")}</span>}
        {row.waiting && <span className="block text-[13px] font-medium text-amber-700">Ждёт подтверждения</span>}
      </span>
      <ChevronRightIcon className="h-5 w-5 shrink-0 text-[#6F675F]" />
    </button>
  );
}

/** Перенос или отмена сеанса. */
function SessionChange({ activityId, session, onDone }: { activityId: string; session: Session; onDone: (sessionId?: string) => void }) {
  const change = session.change!;
  const [state, submit, pending] = useActionState(async (previous: SessionChangeState, form: FormData) => {
    const next = await changeSession(previous, form);
    if (next.done) onDone(next.done.sessionId);
    return next;
  }, {});
  const [kind, setKind] = useState<"TRANSFER" | "CANCEL">(change.canTransfer ? "TRANSFER" : "CANCEL");
  const cancel = kind === "CANCEL";
  return (
    <form action={submit} className="animate-in slide-in-from-right space-y-4 p-4 duration-300 motion-reduce:animate-none sm:p-6">
      <input type="hidden" name="activityId" value={activityId} />
      <input type="hidden" name="sessionId" value={session.id} />
      <input type="hidden" name="expected" value={change.expected} />
      <input type="hidden" name="key" value={change.requestKey} />
      <input type="hidden" name="kind" value={kind} />
      <p className="text-[16px] font-semibold text-[#141210]">{when(session.startsAt)}</p>
      {change.canTransfer && change.canCancel && (
        <SegmentedControl aria-label="Действие с сеансом" value={kind} onChange={setKind}
          options={[{ value: "TRANSFER", label: "Перенести" }, { value: "CANCEL", label: "Отменить" }]} />
      )}
      {!cancel && (
        <label className="block text-[15px] text-[#141210]">Новое время по Минску
          <input type="datetime-local" name="next" required className={`mt-1 block h-14 w-full rounded-2xl bg-white px-4 text-[16px] ${FOCUS}`} />
        </label>
      )}
      <p className="text-[14px] text-[#6F675F]">
        Старое время исчезнет из расписания. Семьи получат уведомление с учётом их настроек. С гостями нужно связаться отдельно. Возвраты не оформляются автоматически.
        {!cancel && " Семья сама принимает предложение, места проверяются при согласии."}
      </p>
      <label key={kind} className="flex items-center gap-3 text-[15px] text-[#141210]">
        <input type="checkbox" name="confirm" required className="h-5 w-5 accent-[#0369A1]" /> Подтверждаю {cancel ? "отмену" : "перенос"}
      </label>
      {state.message && <p role="alert" className="text-[14px] text-[#9B1C31]">{state.message}</p>}
      <button type="submit" disabled={pending} className={cancel ? `${PRIMARY} !bg-[#9B1C31]` : PRIMARY}>
        {cancel ? "Отменить сеанс" : "Предложить перенос"}
      </button>
    </form>
  );
}

/** Кто записался на событие. Данные загружаются только при открытии окна. */
export function EventParticipantsDialog({ open, onOpenChange, onChanged, activityId, title, subtitle, sessionId, date }: Props) {
  const initial: Query = { sessionId: sessionId ?? undefined, date: sessionId ? undefined : date, page: 1, version: 0 };
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState<{ query: Query; data: EventRoster | null } | null>(null);
  const [changing, setChanging] = useState(false);
  const [bookingId, setBookingId] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadEventRoster({ activityId, sessionId: query.sessionId, date: query.date, page: query.page })
      .then((data) => { if (!cancelled) setResult({ query, data }); })
      .catch(() => { if (!cancelled) setResult({ query, data: null }); });
    return () => { cancelled = true; };
  }, [open, activityId, query]);

  const close = (next: boolean) => {
    if (!next) { setChanging(false); setBookingId(null); setQuery(initial); setResult(null); }
    onOpenChange(next);
  };
  const data = result?.query === query ? result.data : undefined;
  const roster = data && "sessions" in data ? data : null;
  const session = roster?.session ?? null;
  const sessions = (result?.data && "sessions" in result.data ? result.data.sessions : []);
  const activeId = session?.id ?? query.sessionId;
  // Одна запись без названия группы: хватает одной плашки с заполненностью.
  const solo = session && !session.title && session.bookings === 1 && session.rows.length === 1 ? session.rows[0] : null;
  const reload = (next: { sessionId?: string; page: number }) => setQuery({ ...next, date: undefined, version: query.version + 1 });

  return (
    <ResponsiveOverlay open={open} onOpenChange={close} a11yTitle={"Участники: " + title} heightMode="tall"
      title={changing || bookingId ? <span className="flex items-center gap-2">
        <button type="button" aria-label="Назад" onClick={() => { setChanging(false); setBookingId(null); }} className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-[#F6F1E9]"><ArrowLeftIcon className="h-5 w-5" /></button>{bookingId ? "Заявка" : "Сеанс"}
      </span> : title}
      subtitle={changing || bookingId ? undefined : subtitle}
      // Заявка прокручивается сама и держит кнопки внизу.
      dialogContentClassName="!max-w-xl bg-[#FBF8F4]" bodyClassName={bookingId ? "bg-[#FBF8F4]" : "min-h-0 overflow-y-auto overscroll-contain bg-[#FBF8F4]"}>
      {bookingId ? (
        <div className="flex min-h-0 flex-1 animate-in flex-col slide-in-from-right duration-300 motion-reduce:animate-none">
          <BookingScreen embedded id={bookingId} onClose={() => setBookingId(null)}
            onDone={() => { reload({ sessionId: session?.id, page: query.page }); onChanged?.(); }} />
        </div>
      ) : changing && session ? (
        <SessionChange activityId={activityId} session={session}
          onDone={(next) => { setChanging(false); reload({ sessionId: next, page: 1 }); onChanged?.(); }} />
      ) : (
        <div className="space-y-4 p-4 sm:p-6">
          {sessions.length > 1 ? (
            <nav aria-label="Выбор сеанса" className="-mx-4 flex gap-2 overflow-x-auto px-4">
              {sessions.map((s) => (
                <button key={s.id} type="button" aria-pressed={s.id === activeId} onClick={() => reload({ sessionId: s.id, page: 1 })}
                  className={`h-11 shrink-0 rounded-full px-4 text-[14px] font-semibold ${s.id === activeId ? "bg-[#0369A1] text-white" : "bg-[#F6F1E9] text-[#141210]"} ${FOCUS}`}>
                  {s.title ? `${s.title} · ${when(s.startsAt)}` : when(s.startsAt)}
                </button>
              ))}
            </nav>
          ) : solo && session ? <p className="text-[15px] text-[#6F675F]">Сеанс {when(session.startsAt)}</p> : null}

          {data === undefined ? <div aria-busy="true" className="animate-pulse rounded-[22px] bg-[#F6F1E9] p-8 text-sm text-[#6F675F]">Загрузка…</div>
            : !roster ? (
              <p role="alert" className="text-[15px] text-[#9B1C31]">
                {data ? "Слишком много запросов. Повторите позже." : "Не удалось загрузить участников."}{" "}
                <button type="button" className="underline" onClick={() => reload({ sessionId: query.sessionId, page: query.page })}>Повторить</button>
              </p>
            ) : !session ? <p className={`${CARD} py-5 text-[15px] text-[#6F675F]`}>Ещё нет сеансов. Добавьте расписание события.</p>
            : <>
              {solo ? (
                <div className={CARD}><Booking row={solo} detail={filled({ adults: solo.adults, children: solo.children, limits: session.limits })} onOpen={setBookingId} /></div>
              ) : (
                <section className={`${CARD} divide-y divide-[#ECE6DD]`}>
                  <header className="py-4">
                    <h3 className="text-[17px] font-semibold text-[#141210]">{session.title || when(session.startsAt)}</h3>
                    <p className="text-[14px] text-[#6F675F]">{filled(session)}</p>
                  </header>
                  {session.rows.map((row) => (
                    <Booking key={row.id} row={row} detail={`${people(row.adults, null, "adults")} · ${people(row.children, null, "children")}`} onOpen={setBookingId} />
                  ))}
                  {!session.rows.length && <p className="py-5 text-center text-[15px] text-[#6F675F]">Пока никто не записался</p>}
                </section>
              )}
              {session.pages > 1 && <div className="flex items-center justify-between text-[14px]">
                <button type="button" className="underline disabled:opacity-40" disabled={session.page === 1} onClick={() => reload({ sessionId: session.id, page: session.page - 1 })}>Назад</button>
                <span>{session.page} из {session.pages}</span>
                <button type="button" className="underline disabled:opacity-40" disabled={session.page === session.pages} onClick={() => reload({ sessionId: session.id, page: session.page + 1 })}>Дальше</button>
              </div>}
              {!session.showNames && session.rows.length > 0 && <p className="text-[13px] text-[#6F675F]">Имена участников видны только в день мероприятия.</p>}
              {session.change && (
                <button type="button" onClick={() => setChanging(true)} className={`h-14 w-full rounded-full bg-[#F6F1E9] text-[16px] font-semibold text-[#141210] ${FOCUS}`}>
                  {session.change.canTransfer ? (session.change.canCancel ? "Перенести или отменить сеанс" : "Перенести сеанс") : "Отменить сеанс"}
                </button>
              )}
            </>}

          {roster && roster.withdrawn.length > 0 && (
            <section className={`${CARD} py-4`}>
              <h3 className="text-[15px] font-semibold text-[#141210]">Заявки снятых сеансов</h3>
              <p className="text-[13px] text-[#6F675F]">Остаются на прежнее время. Проверьте ответ клиента или свяжитесь с ним.</p>
              {roster.withdrawn.map((row) => (
                <button key={row.id} type="button" onClick={() => setBookingId(row.id)} className="block py-2 text-[15px] font-semibold text-[#0369A1]">
                  № {row.number}{row.startsAt && " · " + when(row.startsAt)}
                </button>
              ))}
            </section>
          )}
        </div>
      )}
    </ResponsiveOverlay>
  );
}
