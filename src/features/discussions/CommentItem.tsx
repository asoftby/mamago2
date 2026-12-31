"use client";

import type { ReactNode } from "react";
import { ChatIcon, ClockIcon, HeartFilledIcon, HeartIcon, MenuDotsIcon, SendIcon } from "@/components/icons/solar";
import { useAuthState } from "@/lib/auth/AuthProvider";
import { cn } from "@/lib/utils";
import { initials, publishedReplies, type Comment } from "./model";

export interface CommentActions {
  liked: ReadonlySet<string>;
  like: (item: Comment) => void;
  open: (item: Comment) => void;
  share: (item: Comment) => void;
  menu: (item: Comment) => void;
  /** «Исправить ответ» у отклонённого. */
  fix: (item: Comment) => void;
  rules: () => void;
}

export function Avatar({ name, size = 36 }: { name: string; size?: 28 | 36 | 40 }) {
  // Свои сообщения и поля ввода показывают кружок профиля, как в шапке сайта.
  if (name === "Вы") return <MyAvatar size={size} />;
  return <Circle size={size}>{initials(name)}</Circle>;
}

function MyAvatar({ size }: { size: 28 | 36 | 40 }) {
  const { user } = useAuthState();
  const own = user?.displayName?.trim() || user?.email;
  return (
    <Circle size={size}>
      {user?.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        initials(own || "Вы")
      )}
    </Circle>
  );
}

function Circle({ size, children }: { size: 28 | 36 | 40; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#FFE8DC] font-semibold text-[#A84A22]",
        size === 28 ? "h-7 w-7 text-[11px]" : size === 40 ? "h-10 w-10 text-[13px]" : "h-9 w-9 text-[13px]",
      )}
    >
      {children}
    </span>
  );
}

/** «Вы (Анна)»: в скобках имя из профиля, почту не показываем. */
export function MyName() {
  const name = useAuthState().user?.displayName?.trim();
  return name ? `Вы (${name})` : "Вы";
}

const BADGE = "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold";

function NameRow({ item, author }: { item: Comment; author: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 pr-11 text-[15px]">
      <span className="font-semibold">{item.name === "Вы" ? <MyName /> : item.name}</span>
      <span className="text-[13px] text-[#6F675F]">{item.time}</span>
      {item.owner ? <span className={cn(BADGE, "bg-[#141210] text-white")}>Автор публикации</span> : null}
      {author && !item.owner ? <span className={cn(BADGE, "bg-[#F6F1E9] text-[#3A332B]")}>Автор вопроса</span> : null}
      {item.rep ? <span className={cn(BADGE, "bg-[#FFE8DC] text-[#A84A22]")}>Представитель места</span> : null}
    </span>
  );
}

const ACTION = "inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-1.5 text-[13px]";

const NOTICE = {
  pending: {
    badge: "На проверке",
    tone: "bg-[#FFE8DC] text-[#A84A22]",
    text: "Пока ответ видите только вы. Пришлём уведомление, когда проверим.",
  },
  rejected: {
    badge: "Не опубликован",
    tone: "bg-[#FDECEA] text-[#B3261E]",
    text: "Причина: в ответе есть телефон. Уберите его и отправьте ещё раз.",
  },
  hidden: {
    badge: "Скрыт",
    tone: "bg-[#F6F1E9] text-[#3A332B]",
    text: "На ответ пожаловались. Другие его не видят, пока модератор не примет решение.",
  },
} as const;

/** Значки под опубликованным комментарием или пояснение, почему его видит только автор. */
function CommentFooter({ item, actions }: { item: Comment; actions: CommentActions }) {
  if (item.status !== "published") {
    const notice = NOTICE[item.status];
    return (
      <div className="flex flex-col items-start gap-1.5 pt-1.5 pb-3">
        <span className={cn(BADGE, notice.tone)}>
          {item.status === "pending" ? <ClockIcon className="h-3.5 w-3.5" /> : null}
          {notice.badge}
        </span>
        <span className="text-sm leading-[1.45] text-[#6F675F]">{notice.text}</span>
        {item.status === "rejected" ? (
          <button type="button" className="min-h-11 cursor-pointer text-sm font-semibold underline underline-offset-4" onClick={() => actions.fix(item)}>
            Исправить ответ
          </button>
        ) : null}
        {item.status === "hidden" ? (
          <button type="button" className="min-h-11 cursor-pointer text-sm font-semibold underline underline-offset-4" onClick={actions.rules}>
            Правила обсуждений
          </button>
        ) : null}
      </div>
    );
  }

  const liked = actions.liked.has(item.id);
  const Heart = liked ? HeartFilledIcon : HeartIcon;
  const count = publishedReplies(item).length;
  return (
    <div className="mb-0.5 flex gap-3.5 text-[#6F675F]">
      <button type="button" aria-label="Полезно" aria-pressed={liked} className={cn(ACTION, liked && "text-[#C24E22]")} onClick={() => actions.like(item)}>
        <Heart className={cn("h-5 w-5", liked && "text-[#E86A3A]")} />
        {item.hearts + (liked ? 1 : 0) || ""}
      </button>
      <button type="button" aria-label="Ответить" className={ACTION} onClick={() => actions.open(item)}>
        <ChatIcon className="h-5 w-5" />
        {count || ""}
      </button>
      <button type="button" aria-label="Поделиться" className={ACTION} onClick={() => actions.share(item)}>
        <SendIcon className="h-5 w-5" />
      </button>
    </div>
  );
}

function MoreButton({ item, actions }: { item: Comment; actions: CommentActions }) {
  if (item.status !== "published") return null;
  return (
    <button
      type="button"
      aria-label="Ещё"
      className="absolute -top-2.5 -right-3 inline-flex h-11 w-11 cursor-pointer items-center justify-center text-[#6F675F]"
      onClick={() => actions.menu(item)}
    >
      <MenuDotsIcon className="h-5 w-5" />
    </button>
  );
}

/** Комментарий в ленте: аватар слева; `line` соединяет звенья цепочки. */
export function CommentRow({
  item,
  author = false,
  actions,
  size = 36,
  line = false,
}: {
  item: Comment;
  author?: boolean;
  actions: CommentActions;
  size?: 28 | 36;
  line?: boolean;
}) {
  return (
    <div className="relative flex gap-3">
      <div className={cn("flex shrink-0 flex-col items-center gap-2", size === 28 ? "w-7" : "w-9")}>
        <Avatar name={item.name} size={size} />
        {line ? <span aria-hidden className="w-0.5 flex-1 rounded-full bg-[#D6CEC7]" /> : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <button type="button" className="flex w-full cursor-pointer flex-col gap-1 text-left" onClick={() => actions.open(item)}>
          <NameRow item={item} author={author} />
          <span className="text-base leading-[1.45]">{item.text}</span>
        </button>
        <CommentFooter item={item} actions={actions} />
      </div>
      <MoreButton item={item} actions={actions} />
    </div>
  );
}

/** Открытый комментарий: текст от левого края. */
export function CurrentComment({ item, author, actions }: { item: Comment; author: boolean; actions: CommentActions }) {
  return (
    <div className="relative flex flex-col gap-2.5">
      <div className="flex items-center gap-3">
        <Avatar name={item.name} size={40} />
        <div className="min-w-0 flex-1">
          <NameRow item={item} author={author} />
        </div>
      </div>
      <p className="text-[17px] leading-[1.45]">{item.text}</p>
      <CommentFooter item={item} actions={actions} />
      <MoreButton item={item} actions={actions} />
    </div>
  );
}
