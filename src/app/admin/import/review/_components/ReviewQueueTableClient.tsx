"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import type {
  ImportEntityType,
  ImportMatchStatus,
  ImportReviewStatus,
  ImportReviewTaskStatus,
  ImportSuggestedAction,
} from "@prisma/client";
import type { ImportLinkRecoveryPayload } from "@/server/modules/import/types";
import type { AbwsQualityFlags } from "@/server/modules/import/normalizers/abws-event.normalizer";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { TableContainer } from "@/components/ui/table";
import { CheckCheck, Trash2, X, XCircle } from "@/components/icons/solar";
import { ReviewQueueActions } from "./ReviewQueueActions";
import { bulkPublishImportedEventRecords, bulkRejectImportedRecords } from "../../actions";
import { telegramReviewBadges } from "../../_lib/telegram-review";
import {
  activeQualityFlagBadges,
  formatImportEntity,
  getImportedObjectStage,
  importEntityBadgeClasses,
  suggestedActionClasses,
  suggestedActionLabels,
  taskStatusClasses,
  taskStatusLabels,
} from "../../_lib/import-admin-ui";

type ReviewQueueRow = {
  id: string;
  createdAtLabel: string;
  importedRecord: {
    id: string;
    sourceUrl: string | null;
    entityTypeHint: ImportEntityType | null;
    qualityScore: number | null;
    confidenceScore: number | null;
    matchStatus: ImportMatchStatus | null;
    qualityFlags: AbwsQualityFlags | null;
    normalizedTitle: string | null;
    publishedPlaceId: string | null;
    publishedActivityId: string | null;
    linkRecovery: ImportLinkRecoveryPayload | null;
    reviewStatus: ImportReviewStatus;
    source: {
      id: string;
      name: string;
      slug: string;
    };
  };
  reviewTask: {
    id: string;
    status: ImportReviewTaskStatus;
    suggestedAction: ImportSuggestedAction | null;
  } | null;
};

interface Props {
  records: ReviewQueueRow[];
}

export function ReviewQueueTableClient({ records }: Props) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPending, startBulkTransition] = useTransition();

  const deletableIds = useMemo(
    () =>
      records
        .filter((row) => !row.importedRecord.publishedPlaceId && !row.importedRecord.publishedActivityId)
        .map((row) => row.importedRecord.id),
    [records],
  );

  const allSelected = deletableIds.length > 0 && deletableIds.every((id) => selectedIds.includes(id));
  const someSelected = selectedIds.length > 0 && !allSelected;

  function toggleRow(importedRecordId: string, nextChecked: boolean) {
    setSelectedIds((prev) =>
      nextChecked ? [...new Set([...prev, importedRecordId])] : prev.filter((id) => id !== importedRecordId),
    );
  }

  function toggleAll(nextChecked: boolean) {
    setSelectedIds(nextChecked ? deletableIds : []);
  }

  async function handleBulkDelete() {
    if (selectedIds.length === 0) return;

    const confirmed = window.confirm(
      `Удалить ${selectedIds.length} импортированных объектов?\n\nБудут удалены сырой импорт и связанные задачи на разбор. Это действие нельзя отменить.`,
    );

    if (!confirmed) return;

    startBulkTransition(async () => {
      try {
        const response = await fetch("/admin/import/actions/bulk-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ importedRecordIds: selectedIds }),
        });

        const result = (await response.json()) as { success: boolean; count?: number; error?: string };

        if (!result.success) {
          toast.error(result.error ?? "Не удалось удалить выбранные объекты");
          return;
        }

        toast.success(`Удалено: ${result.count ?? selectedIds.length}`);
        setSelectedIds([]);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Не удалось выполнить массовое удаление");
      }
    });
  }

  function runBulkReview(kind: "publish" | "reject") {
    if (selectedIds.length === 0) return;
    const confirmed = window.confirm(
      kind === "publish"
        ? `Опубликовать выбранное (${selectedIds.length})?\n\nБудут опубликованы только события с рекомендацией «создать новое», заполненными обязательными полями и без конфликтов, дублей и изменений источника. Остальные будут пропущены с указанием причины. События создаются на модерации.`
        : `Отклонить выбранное (${selectedIds.length})?\n\nБудут отклонены только записи, которые ещё ждут решения и не связаны с каталогом.`,
    );
    if (!confirmed) return;

    startBulkTransition(async () => {
      const result =
        kind === "publish"
          ? await bulkPublishImportedEventRecords(selectedIds)
          : await bulkRejectImportedRecords(selectedIds);
      if (!result.success) {
        toast.error(result.error ?? "Не удалось выполнить действие");
        return;
      }
      const failed = (result.results ?? []).some((r) => r.outcome === "failed");
      if (failed) toast.error(result.summary ?? "Есть ошибки");
      else toast.success(result.summary ?? "Готово");
      setSelectedIds([]);
      router.refresh();
    });
  }

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <TableContainer
          minWidthClassName="min-w-[860px]"
          scrollLabel="Очередь ревью импорта, прокручивается по горизонтали"
        >
        <table className="w-full text-sm">
          <thead className="bg-gray-50">
            <tr className="border-b border-gray-200">
              <th className="w-12 px-4 py-3 text-left">
                <Checkbox
                  checked={allSelected ? true : someSelected ? "indeterminate" : false}
                  onCheckedChange={(checked) => toggleAll(checked === true)}
                  aria-label="Выбрать все удаляемые объекты"
                  disabled={deletableIds.length === 0}
                />
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Импортированный объект</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Стадия</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Источник</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Качество</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Итоговая сущность</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Действия</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {records.map((row) => {
              const rec = row.importedRecord;
              const task = row.reviewTask;
              const linkedEntityId = rec.publishedPlaceId ?? rec.publishedActivityId;
              const stage = getImportedObjectStage({
                taskStatus: task?.status,
                reviewStatus: rec.reviewStatus,
                publishedPlaceId: rec.publishedPlaceId,
                publishedActivityId: rec.publishedActivityId,
                linkRecovery: rec.linkRecovery,
                hasReviewTask: Boolean(task),
              });
              const canDelete = !linkedEntityId;
              const qualityFlagBadges = activeQualityFlagBadges(rec.qualityFlags);
              const telegramBadges = telegramReviewBadges(rec.qualityFlags);

              return (
                <tr key={rec.id} className={task?.status === "IN_PROGRESS" ? "bg-blue-50/40" : "hover:bg-gray-50"}>
                  <td className="px-4 py-4 align-top">
                    <Checkbox
                      checked={selectedIds.includes(rec.id)}
                      onCheckedChange={(checked) => toggleRow(rec.id, checked === true)}
                      aria-label={`Выбрать объект ${rec.normalizedTitle ?? rec.id}`}
                      disabled={!canDelete}
                    />
                  </td>
                  <td className="px-4 py-4 align-top">
                    <div className="max-w-[21rem]">
                      <div className="flex flex-wrap items-center gap-2">
                        {rec.entityTypeHint && (
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${importEntityBadgeClasses[rec.entityTypeHint]}`}>
                            {formatImportEntity(rec.entityTypeHint)}
                          </span>
                        )}
                        <span className="font-medium text-gray-900">
                          {rec.normalizedTitle ?? <span className="italic text-gray-400">Без названия</span>}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {task && (
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${taskStatusClasses[task.status]}`}>
                            {taskStatusLabels[task.status]}
                          </span>
                        )}
                        {task?.suggestedAction && (
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${suggestedActionClasses[task.suggestedAction]}`}>
                            {suggestedActionLabels[task.suggestedAction]}
                          </span>
                        )}
                        {!task && (
                          <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-900">
                            Нет задачи ревью (ошибка)
                          </span>
                        )}
                        {telegramBadges.map((badge) => (
                          <span
                            key={badge.key}
                            title={badge.title}
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        ))}
                        {qualityFlagBadges.map((badge) => (
                          <span
                            key={badge.key}
                            title="Пометка не блокирует публикацию — только для ревьюера"
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
                          >
                            ⚑ {badge.label}
                          </span>
                        ))}
                      </div>
                      <div className="mt-2 text-xs text-gray-500">Добавлен {row.createdAtLabel}</div>
                    </div>
                  </td>
                  <td className="px-4 py-4 align-top">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${stage.tone}`}>
                      {stage.label}
                    </span>
                    <p className="mt-2 max-w-xs text-xs leading-5 text-gray-600">{stage.helper}</p>
                  </td>
                  <td className="px-4 py-4 align-top text-xs text-gray-600">
                    <div className="font-medium text-gray-800">{rec.source.name}</div>
                    <div className="mt-1 font-mono text-gray-500">{rec.source.slug}</div>
                    {rec.sourceUrl && (
                      <a href={rec.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-2 block max-w-[16rem] truncate text-blue-600 hover:underline">
                        Открыть исходную страницу
                      </a>
                    )}
                  </td>
                  <td className="px-4 py-4 align-top text-xs text-gray-600">
                    <div>Качество: {rec.qualityScore != null ? `${Math.round(rec.qualityScore * 100)}%` : "—"}</div>
                    <div className="mt-1">Уверенность: {rec.confidenceScore != null ? `${Math.round(rec.confidenceScore * 100)}%` : "—"}</div>
                    <div className="mt-1">Match: {rec.matchStatus ?? "—"}</div>
                  </td>
                  <td className="px-4 py-4 align-top text-xs text-gray-600">
                    {rec.publishedPlaceId ? (
                      <Link href={`/admin/content/places/${rec.publishedPlaceId}`} className="font-medium text-emerald-700 hover:underline">
                        Place #{rec.publishedPlaceId}
                      </Link>
                    ) : rec.publishedActivityId ? (
                      <span className="font-medium text-emerald-700">Event #{rec.publishedActivityId}</span>
                    ) : rec.linkRecovery ? (
                      <span className="text-amber-700">
                        Связанная сущность была удалена
                      </span>
                    ) : rec.reviewStatus === "APPROVED" ? (
                      <span className="text-emerald-700">Ещё не создана</span>
                    ) : (
                      <span className="text-gray-500">Пока нет</span>
                    )}
                    <p className="mt-2 max-w-xs text-xs leading-5 text-gray-500">
                      {rec.linkRecovery
                        ? "Импортный объект снова доступен для удаления, новой публикации или повторной привязки."
                        : canDelete
                        ? "Можно удалить, если сырой импорт больше не нужен."
                        : "Удаление отключено: объект уже связан с сущностью каталога."}
                    </p>
                  </td>
                  <td className="px-4 py-4 align-top">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/import/review/${rec.id}`}
                        className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-gray-700"
                      >
                        Открыть
                      </Link>
                      <ReviewQueueActions
                        importedRecordId={rec.id}
                        taskId={task?.id}
                        taskStatus={task?.status}
                        isApplied={!canDelete}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </TableContainer>
      </div>

      {selectedIds.length > 0 && (
        <div className="fixed bottom-[calc(var(--biz-bar,env(safe-area-inset-bottom))+1rem)] left-1/2 z-40 flex w-[min(92vw,760px)] -translate-x-1/2 flex-col gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-xl sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="text-sm font-medium text-gray-900">Выбрано объектов: {selectedIds.length}</div>
            <div className="text-xs text-gray-500">Удаление работает только для сырого импорта, который ещё не связан с Place/Event. «Опубликовать» берёт только безопасные «создать новое».</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setSelectedIds([])} disabled={bulkPending}>
              <X className="mr-1.5 h-4 w-4" />
              Снять выбор
            </Button>
            <Button className="flex-1 sm:flex-none" onClick={() => runBulkReview("publish")} disabled={bulkPending}>
              <CheckCheck className="mr-1.5 h-4 w-4" />
              Опубликовать
            </Button>
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => runBulkReview("reject")} disabled={bulkPending}>
              <XCircle className="mr-1.5 h-4 w-4" />
              Отклонить
            </Button>
            <Button variant="destructive" className="flex-1 sm:flex-none" onClick={handleBulkDelete} disabled={bulkPending}>
              <Trash2 className="mr-1.5 h-4 w-4" />
              {bulkPending ? "Удаляем…" : "Удалить выбранное"}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
