"use client";

import { TelegramReminder } from "@/components/shared/TelegramReminder";
import { useState } from "react";
import { ChevronDownIcon, ChevronRightIcon, FlagIcon, LinkIcon, SendIcon, StarBoldIcon } from "@/components/icons/solar";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ModalBackButton, ModalCloseButton } from "@/components/ui/modal-close-button";
import { cn } from "@/lib/utils";
import { Avatar, CommentRow, CurrentComment, MyName, type CommentActions } from "./CommentItem";
import { ComposerRow, GREY_PILL, PRIMARY_PILL, BanCard } from "./parts";
import {
  findPath,
  hasContacts,
  plural,
  publishedReplies,
  sortComments,
  type Comment,
  type CommentSort,
} from "./model";

/** Экран окна: вся лента, новое сообщение, «комментарий скрыт» или id комментария. */
export type Screen = "all" | "new" | "gone" | (string & {});

export interface PlaceSummary {
  name: string;
  caption: string | null;
  rating: number | null;
}

export const WARNING = "В тексте есть телефон или ссылка. Сначала его проверит модератор.";
const REASONS = ["Реклама или спам", "Оскорбление", "Данные или фото ребёнка", "Неверная информация", "Другое"];

interface Props {
  topics: Comment[];
  screens: Screen[];
  actions: CommentActions;
  /** Пришли по ссылке на комментарий: сверху переход на страницу места. */
  place: PlaceSummary | null;
  guest: boolean;
  banned: boolean;
  /** Пример вопроса под тему страницы. */
  example: string;
  onBack: () => void;
  onClose: () => void;
  onGo: (screen: Screen) => void;
  onLogin: () => void;
  onSendNew: (text: string) => void;
  onSendReply: (parentId: string, text: string) => void;
  /** Черновик на открытом экране. */
  draft: string;
  onDraft: (text: string) => void;
}

/** Листает так, чтобы открытый комментарий был виден под цепочкой. Один раз на экран. */
function reveal(el: HTMLDivElement | null) {
  if (!el || el.dataset.seen) return;
  el.dataset.seen = "1";
  const box = el.parentElement;
  if (!box) return;
  const room = box.clientHeight * 0.45;
  if (el.offsetTop > room) box.scrollTop = el.offsetTop - room;
}

const ROW = "border-t border-[#141210]/10 pt-4 pb-1";

export function DiscussionWindow(props: Props) {
  const { screens, onClose } = props;
  return (
    <Dialog open={screens.length > 0} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[min(720px,90vh)] flex-col gap-0 overflow-hidden rounded-3xl border-0 bg-white p-0 text-[#141210] sm:max-w-2xl max-sm:!h-[100dvh] max-sm:!max-h-[100dvh] max-sm:!overflow-hidden max-sm:!rounded-none"
      >
        <DialogTitle className="sr-only">Обсуждения</DialogTitle>
        <div className="relative min-h-0 flex-1">
          {/* Экраны лежат стопкой: «Назад» возвращает на то же место в ленте. */}
          {screens.map((screen, i) => (
            <div
              key={`${i}:${screen}`}
              inert={i < screens.length - 1}
              className={cn(
                "absolute inset-0 flex flex-col bg-white",
                i > 0 && "animate-in slide-in-from-right duration-250 motion-reduce:animate-none",
                i < screens.length - 1 && "invisible delay-250 transition-[visibility]",
              )}
            >
              <ScreenView screen={screen} {...props} />
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ScreenView({ screen, ...props }: Props & { screen: Screen }) {
  const { topics, actions, place, guest, banned, onBack, onClose, onGo, onLogin } = props;
  const [sort, setSort] = useState<CommentSort>("useful");
  const path = screen === "all" || screen === "new" || screen === "gone" ? null : findPath(topics, screen);
  const current = path?.at(-1);
  const root = path && path.length > 1 ? path[0] : null;
  const title = screen === "new" ? "Новое сообщение" : screen === "all" || screen === "gone" ? "Обсуждения" : root ? "Ответ" : "Обсуждение";

  return (
    <>
      <div className="flex shrink-0 items-center gap-3 border-b border-[#141210]/10 px-4 py-3">
        <ModalBackButton className="h-11 w-11" onClick={onBack} />
        {root ? (
          <button type="button" aria-label="К началу обсуждения" className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col justify-center text-left" onClick={() => onGo(root.id)}>
            <span className="text-[13px] text-[#6F675F]">Ответ в обсуждении</span>
            <span className="max-w-full truncate text-base font-semibold">{root.text}</span>
          </button>
        ) : (
          <h2 className="t-window flex-1">{title}</h2>
        )}
        <ModalCloseButton size="touch" className="max-sm:hidden" onClick={onClose} />
      </div>

      {place && current ? (
        <button type="button" className="flex min-h-14 shrink-0 cursor-pointer items-center gap-2 border-b border-[#141210]/10 bg-[#FAF7F1] px-4 py-2 text-left text-sm" onClick={onClose}>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-semibold">{place.name}</span>
            {place.caption ? <span className="truncate text-[#6F675F]">{place.caption}</span> : null}
          </span>
          {place.rating != null ? (
            <span className="flex items-center gap-1 font-semibold">
              <StarBoldIcon className="h-3.5 w-3.5 text-[#E86A3A]" />
              {place.rating.toFixed(1)}
            </span>
          ) : null}
          <ChevronRightIcon className="h-4 w-4 text-[#6F675F]" />
        </button>
      ) : null}

      {screen === "all" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-6">
          {banned ? <BanCard /> : <ComposerRow onClick={() => onGo("new")} />}
          {topics.map((topic) => (
            <article key={topic.id} className={ROW}>
              <CommentRow item={topic} actions={actions} />
            </article>
          ))}
        </div>
      ) : screen === "new" ? (
        <NewMessage {...props} />
      ) : current && path ? (
        <>
          <div className="relative min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6">
            {path.slice(0, -1).map((item, i) => (
              <div key={item.id} className="pb-2">
                <CommentRow item={item} author={i > 0 && item.name === path[0].name} actions={actions} line />
              </div>
            ))}
            <div ref={reveal}>
              <CurrentComment item={current} author={path.length > 1 && current.name === path[0].name} actions={actions} />
              <Replies current={current} rootName={path[0].name} sort={sort} onSort={() => setSort(sort === "new" ? "useful" : "new")} actions={actions} />
              {current.name === "Вы" ? <TelegramReminder className="mt-3" /> : null}
            </div>
          </div>
          <Composer {...props} current={current} />
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <h3 className="text-lg font-semibold">Этот комментарий скрыт</h3>
          <p className="max-w-[360px] text-[15px] leading-relaxed text-[#6F675F]">
            Он не прошёл проверку или автор его удалил. Остальное обсуждение можно прочитать.
          </p>
          <button type="button" className={PRIMARY_PILL} onClick={() => onGo("all")}>
            Открыть обсуждение
          </button>
          <button type="button" className={GREY_PILL} onClick={onClose}>
            Перейти к месту
          </button>
        </div>
      )}
      {guest && current ? (
        <div className="shrink-0 px-3 pt-2 pb-3.5">
          <button type="button" className={cn(GREY_PILL, "min-h-14 w-full")} onClick={onLogin}>
            Войти и ответить
          </button>
        </div>
      ) : null}
    </>
  );
}

/** Ответы именно на открытый комментарий; под каждым один лучший ответ, глубже — новый экран. */
function Replies({
  current,
  rootName,
  sort,
  onSort,
  actions,
}: {
  current: Comment;
  rootName: string;
  sort: CommentSort;
  onSort: () => void;
  actions: CommentActions;
}) {
  if (current.replies.length === 0) {
    if (current.status !== "published") return null;
    return <p className="mt-2.5 border-t border-[#141210]/10 py-5 text-[15px] text-[#6F675F]">Ответов пока нет</p>;
  }
  return (
    <>
      <div className="mt-2.5 border-t border-[#141210]/10">
        <button type="button" className="inline-flex min-h-12 cursor-pointer items-center gap-1.5 text-[15px] font-semibold" onClick={onSort}>
          {sort === "new" ? "Сначала новые" : "Сначала полезные"}
          <ChevronDownIcon className="h-4 w-4" />
        </button>
      </div>
      {sortComments(current.replies, sort).map((reply) => {
        const best = sortComments(publishedReplies(reply), "useful")[0];
        const rest = publishedReplies(reply).length - 1;
        return (
          <article key={reply.id} className={ROW}>
            <CommentRow item={reply} author={reply.name === rootName} actions={actions} size={28} />
            {best ? (
              <div className="pt-2.5 pl-10">
                <CommentRow item={best} author={best.name === rootName} actions={actions} size={28} />
              </div>
            ) : null}
            {rest > 0 ? (
              <button type="button" className="ml-20 min-h-11 cursor-pointer text-sm font-medium text-[#6F675F]" onClick={() => actions.open(reply)}>
                Ещё {rest} {plural(rest, "ответ", "ответа", "ответов")}
              </button>
            ) : null}
          </article>
        );
      })}
    </>
  );
}

function Composer({ current, guest, banned, draft, onDraft, onSendReply }: Props & { current: Comment }) {
  if (guest || current.status !== "published") return null;
  if (banned) {
    return (
      <div className="shrink-0 px-3 pb-3.5">
        <BanCard />
      </div>
    );
  }
  const send = () => draft.trim() && onSendReply(current.id, draft.trim());
  return (
    <div className="flex shrink-0 flex-col gap-2 px-3 pt-2 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
      {hasContacts(draft) ? <p className="px-2 text-[13px] leading-[1.45] text-[#A84A22]">{WARNING}</p> : null}
      <div className="flex items-center gap-2.5 rounded-[28px] bg-[#F6F1E9] py-1.5 pr-1.5 pl-3">
        <Avatar name="Вы" size={28} />
        <textarea
          aria-label={`Ответить: ${current.name}`}
          rows={1}
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          placeholder="Добавьте ответ…"
          className="h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none"
        />
        <button type="button" aria-label="Отправить ответ" className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#E86A3A] text-white" onClick={send}>
          <SendIcon className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

function NewMessage({ draft, example, onDraft, onSendNew }: Props) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <div className="flex gap-3">
        <Avatar name="Вы" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="discussion-new" className="text-[15px] font-semibold"><MyName /></label>
          <textarea
            id="discussion-new"
            rows={6}
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            placeholder={`Спросите или посоветуйте. Например: ${example}`}
            className="w-full resize-none bg-transparent text-base leading-[1.45] outline-offset-4"
          />
        </div>
      </div>
      {hasContacts(draft) ? <p className="text-sm leading-normal text-[#A84A22]">{WARNING}</p> : null}
      <p className="border-t border-[#141210]/10 pt-4 text-sm leading-normal text-[#6F675F]">
        Не указывайте телефоны, фамилии и другие данные детей.
      </p>
      <button type="button" className={cn(PRIMARY_PILL, "min-h-14 shrink-0")} onClick={() => draft.trim() && onSendNew(draft.trim())}>
        Отправить
      </button>
    </div>
  );
}

/** «⋯»: ссылка на комментарий и жалоба — одно окно в два шага. */
export function CommentMenu({
  open,
  reported,
  onClose,
  onCopy,
  onReport,
  onRepeat,
}: {
  open: boolean;
  reported: boolean;
  onClose: () => void;
  onCopy: () => void;
  onReport: () => void;
  onRepeat: () => void;
}) {
  const [reasons, setReasons] = useState(false);
  const [reason, setReason] = useState(0);
  const close = () => {
    setReasons(false);
    setReason(0);
    onClose();
  };
  const item = "flex min-h-[52px] w-full cursor-pointer items-center gap-3 text-left text-base";
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent showCloseButton={false} className="gap-1 rounded-3xl p-5 text-[#141210] sm:max-w-md">
        <div className="flex items-center justify-between gap-3">
          <DialogTitle>{reasons ? "Что не так с комментарием?" : "Комментарий"}</DialogTitle>
          <ModalCloseButton size="touch" onClick={close} />
        </div>
        {reasons ? (
          <>
            {REASONS.map((label, i) => (
              <label key={label} className="flex min-h-12 cursor-pointer items-center gap-3 text-base">
                <input type="radio" name="discussion-report" className="h-5 w-5 accent-[#E86A3A]" checked={reason === i} onChange={() => setReason(i)} />
                {label}
              </label>
            ))}
            <button
              type="button"
              className={cn(PRIMARY_PILL, "mt-2 min-h-14")}
              onClick={() => {
                onReport();
                close();
              }}
            >
              Пожаловаться
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={item}
              onClick={() => {
                onCopy();
                close();
              }}
            >
              <LinkIcon className="h-5 w-5" />
              Скопировать ссылку
            </button>
            <button
              type="button"
              className={cn(item, "text-[#B3261E]")}
              onClick={() => {
                if (!reported) return setReasons(true);
                onRepeat();
                close();
              }}
            >
              <FlagIcon className="h-5 w-5" />
              Пожаловаться
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
