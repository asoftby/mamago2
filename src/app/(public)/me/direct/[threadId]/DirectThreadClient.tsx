"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, MessageSquare } from "lucide-react";
import { DirectActorType } from "@prisma/client";
import type { UnifiedConversationDetail } from "@/server/services/direct/directConversation.service";
import { BackButton } from "@/components/ui/back-button";
import { MessageList } from "@/components/direct/MessageList";
import { useDirectInbox } from "@/components/direct/DirectInboxContext";
import { DirectComplaintModal } from "@/components/direct/DirectComplaintModal";
import { toast } from "@/lib/toast";
import { BUSINESS_DIRECT_HREF } from "@/lib/business/navigation";
import styles from "@/components/direct/direct.module.css";

// Polling only while this screen is open — no global notification-bridge
// reuse here on purpose (that one is for the bell across the whole app).
const POLL_MS = 45_000;

const QUICK_REPLIES = [
  "Здравствуйте! Спасибо за обращение.",
  "Да, эта дата свободна.",
  "К сожалению, дата уже занята.",
  "Мы свяжемся с вами в ближайшее время.",
  "Спасибо! Ждём вас.",
];

interface Props {
  initialDetail: UnifiedConversationDetail;
  businessMode?: boolean;
}

function statusLabel(status: UnifiedConversationDetail["occasions"][number]["status"]): string {
  switch (status) {
    case "BLOCKED":
      return "Заблокирован";
    case "ARCHIVED":
      return "Архив";
    case "CLOSED":
      return "Завершена";
    default:
      return "В работе";
  }
}

export function DirectThreadClient({ initialDetail, businessMode = false }: Props) {
  const [detail, setDetail] = useState(initialDetail);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [complaintOpen, setComplaintOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const markedReadRef = useRef(false);
  const inbox = useDirectInbox();
  const threadRef = useRef<HTMLDivElement>(null);

  const isBusinessViewer = detail.viewerRole === "BUSINESS";
  const mineSenderTypes: DirectActorType[] = isBusinessViewer
    ? [DirectActorType.BUSINESS, DirectActorType.ADMIN]
    : [DirectActorType.CUSTOMER];

  const anchorThreadId = detail.occasions[detail.occasions.length - 1]?.threadId ?? null;
  const complaintTargetThreadId = detail.replyTargetThreadId ?? anchorThreadId;
  const latestOccasion = detail.occasions[detail.occasions.length - 1];
  const lastMessage = detail.messages[detail.messages.length - 1];
  const lastIsMine = Boolean(lastMessage && mineSenderTypes.includes(lastMessage.senderType));
  // Business: the client wrote last, so the reply is owed by the business.
  // Customer: only the customer's own message is still unanswered — once the
  // business has replied there is nothing to wait for.
  const showWaitingBanner =
    detail.canWrite && Boolean(lastMessage) && (isBusinessViewer ? !lastIsMine : lastIsMine);

  // Mark-read once on mount, across every occasion — not on every poll.
  useEffect(() => {
    if (markedReadRef.current) return;
    markedReadRef.current = true;
    for (const occasion of detail.occasions) {
      fetch(`/api/direct/${occasion.threadId}/read${businessMode ? "?as=business" : ""}`, { method: "POST", credentials: "include" }).catch(() => {});
    }
    // Two-column inbox: drop this conversation's unread badge in the list without refetching it.
    inbox?.markThreadsRead(detail.occasions.map((occasion) => occasion.threadId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Открываем на последнем сообщении и держимся у него после отправки.
  // Десктоп прокручивает колонку диалога, телефон — страницу.
  useEffect(() => {
    if (businessMode && !inbox) return;
    const scroller = threadRef.current?.closest<HTMLElement>("[data-inbox-detail]");
    if (scroller && window.matchMedia("(min-width: 1024px)").matches) scroller.scrollTop = scroller.scrollHeight;
    else window.scrollTo({ top: document.documentElement.scrollHeight });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.messages.length]);

  useEffect(() => {
    if (!anchorThreadId) return;
    let intervalId: number | null = null;

    async function refresh() {
      try {
        const res = await fetch(`/api/direct/${anchorThreadId}${businessMode ? "?as=business" : ""}`, { credentials: "include" });
        if (!res.ok) return;
        setDetail(await res.json());
      } catch {
        // Silent — next tick retries.
      }
    }

    function start() {
      if (intervalId !== null) return;
      intervalId = window.setInterval(refresh, POLL_MS);
    }
    function stop() {
      if (intervalId === null) return;
      window.clearInterval(intervalId);
      intervalId = null;
    }
    function onVisibility() {
      if (document.visibilityState === "visible") {
        void refresh();
        start();
      } else {
        stop();
      }
    }

    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [anchorThreadId, businessMode]);

  async function refreshDetail() {
    if (!anchorThreadId) return;
    const res = await fetch(`/api/direct/${anchorThreadId}${businessMode ? "?as=business" : ""}`, { credentials: "include" });
    if (res.ok) setDetail(await res.json());
  }

  async function sendMessage() {
    const trimmed = body.trim();
    if (!trimmed || sending || !detail.replyTargetThreadId) return;
    setSending(true);
    try {
      const res = await fetch(`/api/direct/${detail.replyTargetThreadId}/messages${businessMode ? "?as=business" : ""}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ body: trimmed }),
      });
      if (res.ok) {
        setBody("");
        await refreshDetail();
      } else {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error ?? "Не удалось отправить сообщение");
      }
    } finally {
      setSending(false);
    }
  }

  async function completeConversation() {
    if (completing || !detail.replyTargetThreadId) return;
    setCompleting(true);
    try {
      const res = await fetch(`/api/business/direct/${detail.replyTargetThreadId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "complete" }),
      });
      if (res.ok) {
        await refreshDetail();
        toast.success("Обращение завершено");
      } else {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error ?? "Не удалось завершить обращение");
      }
    } finally {
      setCompleting(false);
    }
  }

  const content = (
    <>
      <div ref={threadRef} className={`${styles.threadWrap} ${styles.threadWrapPersonal}`}>
        <header className="flex items-center gap-3 border-b border-[#EFE9DF] pb-3">
          <BackButton
            href={businessMode ? BUSINESS_DIRECT_HREF : "/me/direct"}
            aria-label={businessMode ? "Все сообщения" : "Мои сообщения"}
            className="h-11 w-11 border-0 bg-[#F6F1E9] text-[#141210] lg:hidden"
          />
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full text-[17px] font-semibold ${businessMode ? "bg-[#E0F2FE] text-[#0369A1]" : "bg-[#FFE8DC] text-[#A84A22]"}`}>
            {businessMode ? (
              <MessageSquare aria-hidden="true" size={20} />
            ) : detail.counterpartyLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={detail.counterpartyLogoUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              detail.counterpartyName.slice(0, 1).toUpperCase()
            )}
          </span>
          <div className="min-w-0">
            <h2 className="!m-0 truncate !text-[18px] font-semibold !leading-tight text-[#141210]">{detail.counterpartyName}</h2>
            {latestOccasion ? <p className="truncate text-[13px] text-[#8a8179]">{statusLabel(latestOccasion.status)}</p> : null}
          </div>
          <button type="button" onClick={() => setComplaintOpen(true)} className="ml-auto min-h-11 shrink-0 text-[13px] text-[#8a8179]">
            Пожаловаться
          </button>
        </header>

        {showWaitingBanner && (
          <div className={`${styles.banner} ${styles.bannerWaiting}`}>
            {isBusinessViewer ? "Клиент ждёт ответа." : "Ожидаем ответ."}
          </div>
        )}

        <MessageList
          occasions={detail.occasions}
          messages={detail.messages}
          mineSenderTypes={mineSenderTypes}
        />

        {!detail.canWrite && (
          <div className={`${styles.banner} ${styles.bannerArchived}`}>
            {detail.occasions.some((o) => o.status === "BLOCKED")
              ? "Переписка временно ограничена модератором."
              : "Все обращения по этому диалогу завершены или в архиве — можно читать, но не отвечать."}
          </div>
        )}

        {detail.canWrite && isBusinessViewer && (
          <>
            <div className="mt-4 flex gap-2 overflow-x-auto [scrollbar-width:none]" aria-label="Быстрые ответы">
              {QUICK_REPLIES.map((reply) => (
                <button
                  key={reply}
                  type="button"
                  onClick={() => setBody((prev) => (prev.trim() ? `${prev.trim()} ${reply}` : reply))}
                  className="min-h-10 shrink-0 whitespace-nowrap rounded-full bg-[#F6F1E9] px-4 text-[14px] text-[#141210]"
                >
                  {reply}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void completeConversation()}
              disabled={completing}
              className="mt-2 min-h-11 text-[14px] font-semibold text-[#0369A1] disabled:opacity-50"
            >
              Завершить обращение
            </button>
          </>
        )}

        {detail.canWrite && (
          <div className={styles.inputBar}>
            <textarea
              className={styles.inputTextarea}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Написать сообщение..."
              rows={1}
            />
            <button
              type="button"
              className={styles.sendBtn}
              disabled={!body.trim() || sending}
              onClick={() => void sendMessage()}
              aria-label="Отправить"
              title="Отправить"
            >
              <ArrowUp aria-hidden="true" size={20} strokeWidth={2.4} />
            </button>
          </div>
        )}

        {!isBusinessViewer && latestOccasion?.status === "CLOSED" && (
          <div className={styles.ratingCard}>
            <div className={styles.ratingTitle}>Оцените общение</div>
            <div className={styles.ratingStars}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`${styles.starBtn} ${n <= rating ? styles.starBtnActive : ""}`}
                  onClick={() => setRating(n)}
                  aria-label={`${n} из 5`}
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2l2.9 6.5 7.1.6-5.4 4.7 1.6 7-6.2-3.9L5.8 20.8l1.6-7L2 9.1l7.1-.6z" />
                  </svg>
                </button>
              ))}
            </div>
            <p className={styles.ratingNote}>
              {ratingSubmitted
                ? "Спасибо! Оценки диалогов пока не влияют на рейтинг — эта функция появится позже."
                : "Это не публичный отзыв — оценка поможет нам понимать качество общения с бизнесом."}
            </p>
            {!ratingSubmitted && rating > 0 && (
              <button
                type="button"
                onClick={() => setRatingSubmitted(true)}
                style={{
                  marginTop: 12, height: 40, padding: "0 20px", borderRadius: 99, border: 0,
                  background: "#E86A3A", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer",
                }}
              >
                Отправить оценку
              </button>
            )}
          </div>
        )}
      </div>

      {complaintTargetThreadId && (
        <DirectComplaintModal open={complaintOpen} onOpenChange={setComplaintOpen} threadId={complaintTargetThreadId} />
      )}
    </>
  );

  // Кабинет отличается только цветом: те же классы диалога, синий вместо оранжевого.
  return <div className={businessMode ? `${styles.page} ${styles.toneBusiness}` : styles.page}>{content}</div>;
}
