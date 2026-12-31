"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { Loader2 } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import type { ModerationQueueTableItem } from "./ModerationQueueTable";

type ModerationKind = ModerationQueueTableItem["kind"];
type Action = "APPROVE" | "REJECT" | "NEEDS_REVISION";

type Props = {
  item: ModerationQueueTableItem;
  onResolved: (rowKey: string) => void;
};

const ENDPOINTS = {
  PLACE: "places",
  PLACE_UPDATE: "revisions",
  EVENT: "events",
  OFFER: "offers",
  REVIEW: "reviews/event-reviews",
  PLACE_REVIEW: "reviews/place-reviews",
} as const;

/** У отзывов свои адреса и формат решения — всё различие собрано здесь. */
function buildRequest(item: Props["item"], action: Action, reason?: string) {
  const url = `/api/admin/moderation/${ENDPOINTS[item.kind as keyof typeof ENDPOINTS]}/${item.moderationId}`;
  if (item.kind === "REVIEW") {
    const body = action === "APPROVE"
      ? { action: "publish", version: item.version }
      : { action: "reject", version: item.version, reason: reason?.trim() };
    return { url, method: "PATCH", body };
  }
  if (item.kind === "PLACE_REVIEW") {
    return { url, method: "PATCH", body: { status: action === "APPROVE" ? "PUBLISHED" : "HIDDEN" } };
  }
  const comment = action === "REJECT"
    ? reason?.trim() || "Отклонено модератором."
    : action === "NEEDS_REVISION" ? reason?.trim() : undefined;
  return { url, method: "POST", body: { action, comment } };
}

function getRejectPlaceholder(kind: ModerationKind): string {
  if (kind === "PLACE") return "Например: недостаточно данных для публикации.";
  if (kind === "PLACE_UPDATE") return "Например: правки требуют доработки перед публикацией.";
  if (kind === "EVENT") return "Например: событие не прошло проверку качества.";
  if (kind === "REVIEW" || kind === "PLACE_REVIEW") return "Например: отзыв не о посещении.";
  return "Например: предложение не соответствует правилам публикации.";
}

export function ModerationQueueRowActions({ item, onResolved }: Props) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionReason, setRevisionReason] = useState("");
  const [rejectReason, setRejectReason] = useState("");

  // Правку опубликованного предложения решают только после сравнения «было — стало».
  const reviewOnly = item.kind === "OFFER_UPDATE";
  const isReview = item.kind === "REVIEW" || item.kind === "PLACE_REVIEW";

  const handleModeration = async (action: Action, reason?: string) => {
    setIsSubmitting(true);
    try {
      const { url, method, body } = buildRequest(item, action, reason);
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.error === "string" ? json.error : "Не удалось выполнить действие");
      }

      onResolved(`${item.kind}:${item.id}`);
      router.refresh();
      toast.success(isReview ? (action === "APPROVE" ? "Отзыв опубликован" : "Отзыв отклонён") : action === "APPROVE" ? "Публикация одобрена" : action === "NEEDS_REVISION" ? "Публикация возвращена на доработку" : "Публикация отклонена");
      if (action === "NEEDS_REVISION") {
        setRevisionOpen(false);
        setRevisionReason("");
      }
      if (action === "REJECT") {
        setRejectOpen(false);
        setRejectReason("");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка модерации");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={item.reviewHref}
          className="text-sm font-medium text-gray-600 transition hover:text-gray-950 hover:underline"
        >
          Открыть
        </Link>
        {reviewOnly ? null : (
          <>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleModeration("APPROVE")}
              disabled={isSubmitting}
              className="min-w-[112px]"
            >
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Опубликовать
            </Button>
            {item.kind === "OFFER" ? (
              <Button type="button" size="sm" variant="outline" disabled={isSubmitting} onClick={() => setRevisionOpen(true)}>
                Запросить правки
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => setRejectOpen(true)}
              className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
            >
              Отклонить
            </Button>
          </>
        )}
      </div>

      <AlertDialog open={revisionOpen} onOpenChange={setRevisionOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Вернуть предложение на доработку?</AlertDialogTitle>
            <AlertDialogDescription>
              Бизнес получит замечание и сможет исправить предложение перед повторной модерацией.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <label htmlFor={`revision-reason-${item.id}`} className="text-sm font-medium text-gray-800">
              Что необходимо исправить
            </label>
            <Textarea
              id={`revision-reason-${item.id}`}
              value={revisionReason}
              onChange={(event) => setRevisionReason(event.target.value)}
              placeholder="Например: укажите цену или выберите «Цена по запросу»."
              className="min-h-[88px] resize-none"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSubmitting}>Отмена</AlertDialogCancel>
            <Button type="button" size="sm" disabled={isSubmitting || !revisionReason.trim()} onClick={() => void handleModeration("NEEDS_REVISION", revisionReason)}>
              Запросить правки
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{isReview ? "Отклонить отзыв?" : "Отклонить публикацию?"}</AlertDialogTitle>
            <AlertDialogDescription>
              Запись уйдёт из очереди модерации. Причину можно оставить коротко, без лишней формальности.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <label htmlFor={`reject-reason-${item.id}`} className="text-sm font-medium text-gray-800">
              Причина
            </label>
            <Textarea
              id={`reject-reason-${item.id}`}
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder={getRejectPlaceholder(item.kind)}
              className="min-h-[88px] resize-none"
            />
            <p className="text-xs text-gray-500">
              {item.kind === "REVIEW" ? "Причина обязательна." : item.kind === "PLACE_REVIEW" ? "Отзыв будет скрыт, причина не сохраняется." : "Если поле оставить пустым, будет использована короткая системная причина."}
            </p>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSubmitting}>Отмена</AlertDialogCancel>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={isSubmitting || (item.kind === "REVIEW" && !rejectReason.trim())}
              onClick={() => void handleModeration("REJECT", rejectReason)}
            >
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Отклонить
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
