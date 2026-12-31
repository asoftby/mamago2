"use client";

import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ModalCloseButton } from "@/components/ui/modal-close-button";
import { buildAuthUrl } from "@/lib/auth/redirectTo";
import { cn } from "@/lib/utils";
import { CommentRow, type CommentActions } from "./CommentItem";
import { CommentMenu, DiscussionWindow, type PlaceSummary, type Screen } from "./DiscussionWindow";
import { FIXTURE_TOPICS } from "./fixtures";
import { BanCard, ComposerRow, GREY_PILL, PRIMARY_PILL } from "./parts";
import {
  findPath,
  hasContacts,
  removeComment,
  updateComment,
  questionExample,
  type Comment,
  type CommentStatus,
} from "./model";

/** Параметр ссылки на комментарий. */
const PARAM = "comment";

/**
 * `?talk=…` — только чтобы посмотреть состояния из макета, пока нет сервера:
 * empty, ban, pending, rejected, hidden.
 */
function demoTopics(state: string | null): Comment[] {
  if (state === "empty") return [];
  const own: Partial<Record<string, string>> = {
    pending: "Были в будни — коляска прошла везде.",
    rejected: "Звоните мне, подскажу дорогу: +375 29 000-00-00",
    hidden: "Не тратьте время, там всё плохо.",
  };
  const text = state ? own[state] : undefined;
  if (!text) return FIXTURE_TOPICS;
  return updateComment(FIXTURE_TOPICS, "t0", (topic) => ({
    ...topic,
    replies: [...topic.replies, mine("t0.mine", text, state as CommentStatus)],
  }));
}

const mine = (id: string, text: string, status: CommentStatus): Comment => ({
  id, name: "Вы", time: "сейчас", text, hearts: 0, status, replies: [],
});

const EMPTY = {
  place: { title: "Были здесь? Подскажите другим", text: "С чего начать, что взять с собой, где удобно с малышом. Один совет уже поможет." },
  publication: { title: "Что думаете? Обсудите с родителями", text: "Задайте вопрос по теме или поделитесь своим опытом." },
};

/** Блок «Обсуждения» на страницах мест, событий и публикаций и всё, что из него открывается. */
export function DiscussionsSection({
  place,
  guest,
  embedded = false,
  subject = "place",
  primary = true,
  id = "talk",
}: {
  place: PlaceSummary;
  guest: boolean;
  /** Внутри колонки страницы события: без своих боковых полей и второй колонки. */
  embedded?: boolean;
  /** Под публикацией не спрашиваем «Были здесь?». */
  subject?: "place" | "publication";
  /** false у подгруженных следом материалов: ссылку на комментарий и якорь берёт только первый. */
  primary?: boolean;
  /** Якорь блока: на него ведёт счётчик обсуждений в шапке. */
  id?: string;
}) {
  const router = useRouter();
  const [topics, setTopics] = useState(FIXTURE_TOPICS);
  const [screens, setScreens] = useState<Screen[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [liked, setLiked] = useState<ReadonlySet<string>>(new Set());
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  const [menu, setMenu] = useState<string | null>(null);
  const [askLogin, setAskLogin] = useState(false);
  const [banned, setBanned] = useState(false);
  const [byLink, setByLink] = useState(false);
  const [toast, setToast] = useState("");
  const timer = useRef<number>(undefined);
  const sent = useRef(0);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const state = query.get("talk");
    const id = primary ? query.get(PARAM) : null;
    const list = demoTopics(state);
    // Адрес известен только в браузере: читаем один раз после гидратации.
    /* eslint-disable react-hooks/set-state-in-effect */
    setTopics(list);
    setBanned(state === "ban");
    if (id) {
      const path = findPath(list, id);
      setByLink(true);
      setScreens([path?.every((c) => c.status === "published") ? id : "gone"]);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => window.clearTimeout(timer.current);
  }, [primary]);

  const top = screens.at(-1);

  const urlFor = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set(PARAM, id);
    else url.searchParams.delete(PARAM);
    return url;
  };

  /** Адрес всегда указывает на открытый комментарий: им можно поделиться и вернуться после входа. */
  const show = (next: Screen[]) => {
    setScreens(next);
    const last = next.at(-1);
    const id = last && findPath(topics, last) ? last : null;
    window.history.replaceState(window.history.state, "", urlFor(id));
    if (next.length === 0) setByLink(false);
  };

  const say = (text: string) => {
    window.clearTimeout(timer.current);
    setToast(text);
    timer.current = window.setTimeout(() => setToast(""), 4000);
  };

  const go = (screen: Screen) => {
    if (screen === "new" && guest) return setAskLogin(true);
    const at = screens.indexOf(screen);
    show(at < 0 ? [...screens, screen] : screens.slice(0, at + 1));
  };

  const share = async (id: string) => {
    const link = urlFor(id).toString();
    try {
      await navigator.clipboard.writeText(link);
      say("Ссылка на этот комментарий скопирована");
    } catch {
      say(link);
    }
  };

  const actions: CommentActions = {
    liked,
    like: (item) => {
      if (guest) return setAskLogin(true);
      const next = new Set(liked);
      if (!next.delete(item.id)) next.add(item.id);
      setLiked(next);
    },
    open: (item) => go(item.id),
    share: (item) => void share(item.id),
    menu: (item) => setMenu(item.id),
    fix: (item) => {
      const parent = findPath(topics, item.id)?.at(-2);
      setTopics(removeComment(topics, item.id));
      if (parent) {
        setDrafts({ ...drafts, [parent.id]: item.text });
        go(parent.id);
      }
    },
    // Текста правил пока нет: страницу напишем вместе с сервером.
    rules: () => say("Страницу с правилами ещё нужно написать"),
  };

  /** Новые сообщения и ответы до появления сервера живут только в этой вкладке. */
  const create = (parentId: string | null, text: string) => {
    // Первые сообщения нового автора и контакты всегда идут на проверку.
    const status: CommentStatus = sent.current++ < 3 || hasContacts(text) ? "pending" : "published";
    const id = `${parentId ?? "new"}.mine${sent.current}`;
    const item = mine(id, text, status);
    setTopics(
      parentId
        ? updateComment(topics, parentId, (c) => ({ ...c, replies: [...c.replies, item] }))
        : [item, ...topics],
    );
    setDrafts({ ...drafts, [parentId ?? "new"]: "" });
    const what = parentId ? "Ответ" : "Сообщение";
    say(status === "pending" ? `${what} ${parentId ? "отправлен" : "отправлено"} на проверку` : `${what} ${parentId ? "опубликован" : "опубликовано"}`);
    return id;
  };

  const empty = EMPTY[subject];
  const login = () => router.push(buildAuthUrl({ redirectTo: window.location.pathname + window.location.search }));
  const draftKey = top ?? "new";

  return (
    <section id={id} className={cn("w-full scroll-mt-24 text-[#141210]", embedded ? "mt-9" : "mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-7")}>
      <div className={embedded ? undefined : "lg:grid lg:grid-cols-[260px_minmax(0,720px)] lg:gap-x-12"}>
        <div className="flex flex-col gap-1 pb-2">
          <h2 className={BLOCK_HEADING}>Обсуждения</h2>
          <p className="text-[15px] text-[#6F675F]">Вопросы и советы родителей</p>
        </div>
        {topics.length === 0 ? (
          <div className="mt-2 flex flex-col gap-3 rounded-3xl bg-[#FAF7F1] p-5">
            <p className="text-lg font-semibold">{empty.title}</p>
            <p className="text-[15px] leading-normal text-[#6F675F]">
              {empty.text}
            </p>
            {banned ? (
              <BanCard />
            ) : (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={PRIMARY_PILL} onClick={() => go("new")}>Дать первый совет</button>
                <button type="button" className={cn(GREY_PILL, "bg-white")} onClick={() => go("new")}>Задать вопрос</button>
              </div>
            )}
          </div>
        ) : (
          <div>
            {banned ? <BanCard /> : <ComposerRow onClick={() => go("new")} />}
            {topics.slice(0, 3).map((topic) => (
              <article key={topic.id} className="border-t border-[#141210]/10 pt-4 pb-1">
                <CommentRow item={topic} actions={actions} />
              </article>
            ))}
            <button type="button" className={cn(GREY_PILL, "mt-3 w-full")} onClick={() => go("all")}>
              Все обсуждения ({topics.length})
            </button>
          </div>
        )}
      </div>

      <DiscussionWindow
        topics={topics}
        screens={screens}
        actions={actions}
        place={byLink ? place : null}
        guest={guest}
        banned={banned}
        example={questionExample(subject, `${place.name} ${place.caption ?? ""}`)}
        onBack={() => show(screens.slice(0, -1))}
        onClose={() => show([])}
        onGo={go}
        onLogin={() => setAskLogin(true)}
        onSendNew={(text) => {
          const id = create(null, text);
          setScreens([...screens.slice(0, -1), id]);
        }}
        onSendReply={create}
        draft={drafts[draftKey] ?? ""}
        onDraft={(text) => setDrafts({ ...drafts, [draftKey]: text })}
      />

      <CommentMenu
        open={menu !== null}
        reported={menu !== null && reported.has(menu)}
        onClose={() => setMenu(null)}
        onCopy={() => menu && void share(menu)}
        onReport={() => {
          if (!menu) return;
          setReported(new Set(reported).add(menu));
          say("Спасибо. Модератор проверит комментарий.");
        }}
        onRepeat={() => say("Вы уже пожаловались на этот комментарий")}
      />

      <Dialog open={askLogin} onOpenChange={setAskLogin}>
        <DialogContent showCloseButton={false} className="gap-3 rounded-3xl p-5 text-[#141210] sm:max-w-md">
          <div className="flex items-center justify-between gap-3">
            <DialogTitle>Войдите, чтобы ответить</DialogTitle>
            <ModalCloseButton size="touch" onClick={() => setAskLogin(false)} />
          </div>
          <p className="text-base leading-normal text-[#3A332B]">
            Читать можно и без входа. Чтобы писать, войдите и один раз подтвердите телефон. Другие его не увидят.
          </p>
          <button type="button" className={cn(PRIMARY_PILL, "min-h-14")} onClick={login}>Войти</button>
          <button type="button" className={GREY_PILL} onClick={() => setAskLogin(false)}>Вернуться к обсуждению</button>
        </DialogContent>
      </Dialog>

      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-24 z-[90] mx-auto max-w-[400px]">
        {toast ? <p className="rounded-2xl bg-[#141210] px-4 py-3.5 text-sm leading-[1.45] break-words text-white">{toast}</p> : null}
      </div>
    </section>
  );
}
