"use client";

import { useMemo, useState } from "react";
import { FileText, RefreshCw, Calendar, Tag, Star } from "@/components/icons/solar";
import { ModerationQueueRowActions } from "./ModerationQueueRowActions";
import { TableContainer } from "@/components/ui/table";
import { DataCard, DataCardActions, DataCardHeader, DataCardList } from "@/components/ui/data-card-list";

export type ModerationQueueTableItem = {
  id: string;
  moderationId: string;
  kind: "PLACE" | "PLACE_UPDATE" | "EVENT" | "OFFER" | "OFFER_UPDATE" | "REVIEW" | "PLACE_REVIEW";
  title: string;
  /** Текст отзыва или перечень изменённого. */
  text?: string;
  /** Версия отзыва: сервер не опубликует то, что автор успел изменить. */
  version?: string;
  cityName: string | null;
  businessName: string;
  submittedAtLabel: string;
  reviewHref: string;
};

const KINDS = {
  PLACE: { label: "Место", icon: FileText, tone: "text-blue-600" },
  PLACE_UPDATE: { label: "Изменение", icon: RefreshCw, tone: "text-amber-600" },
  EVENT: { label: "Событие", icon: Calendar, tone: "text-violet-600" },
  OFFER: { label: "Предложение", icon: Tag, tone: "text-emerald-600" },
  OFFER_UPDATE: { label: "Изменение", icon: RefreshCw, tone: "text-amber-600" },
  REVIEW: { label: "Отзыв", icon: Star, tone: "text-orange-600" },
  PLACE_REVIEW: { label: "Отзыв", icon: Star, tone: "text-orange-600" },
} as const;

function TypeCell({ kind }: { kind: ModerationQueueTableItem["kind"] }) {
  const { label, icon: Icon, tone } = KINDS[kind];
  return (
    <span className={`flex items-center gap-2 font-medium ${tone}`}>
      <Icon className="h-4 w-4" />
      {label}
    </span>
  );
}

export function ModerationQueueTable({
  items,
}: {
  items: ModerationQueueTableItem[];
}) {
  const [resolvedIds, setResolvedIds] = useState<string[]>([]);

  const visibleItems = useMemo(
    () =>
      items.filter((item) => !resolvedIds.includes(`${item.kind}:${item.id}`)),
    [items, resolvedIds],
  );

  const handleResolved = (rowKey: string) => {
    setResolvedIds((current) => (current.includes(rowKey) ? current : [...current, rowKey]));
  };

  if (visibleItems.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
        <p className="text-lg font-medium text-gray-900">Очередь пуста</p>
        <p className="mt-2 text-sm text-gray-500">
          Сейчас нет публикаций, ожидающих решения по местам, событиям, предложениям или отзывам.
        </p>
      </div>
    );
  }

  return (
    <>
      <DataCardList>
        {visibleItems.map((item) => (
          <DataCard key={`${item.kind}-${item.id}`} className="rounded-2xl">
            <TypeCell kind={item.kind} />
            <DataCardHeader className="mt-2" title={item.title} />
            <p className="mt-1 text-sm text-gray-500">
              {[item.businessName, item.cityName, item.submittedAtLabel].filter(Boolean).join(" · ")}
            </p>
            {item.text ? <p className="mt-2 whitespace-pre-line text-sm text-gray-800">{item.text}</p> : null}
            <DataCardActions>
              <ModerationQueueRowActions item={item} onResolved={handleResolved} />
            </DataCardActions>
          </DataCard>
        ))}
      </DataCardList>

      <div className="hidden overflow-hidden rounded-2xl border border-gray-200 bg-white md:block">
        <TableContainer minWidthClassName="min-w-[720px]" scrollLabel="Очередь модерации, прокручивается по горизонтали">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 bg-gray-50">
              <tr>
                {["Тип", "Название", "Город", "Автор", "Подано", "Решение"].map((title) => (
                  <th key={title} className="px-4 py-3 text-left font-medium text-gray-600">{title}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {visibleItems.map((item) => (
                <tr key={`${item.kind}-${item.id}`} className="align-top transition hover:bg-gray-50">
                  <td className="px-4 py-3"><TypeCell kind={item.kind} /></td>
                  <td className="max-w-[360px] px-4 py-3 font-medium text-gray-900">
                    {item.title}
                    {item.text ? <p className="mt-1 whitespace-pre-line font-normal text-gray-600">{item.text}</p> : null}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{item.cityName || "—"}</td>
                  <td className="px-4 py-3 text-gray-600">{item.businessName}</td>
                  <td className="px-4 py-3 text-gray-600">{item.submittedAtLabel}</td>
                  <td className="px-4 py-3">
                    <ModerationQueueRowActions item={item} onResolved={handleResolved} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableContainer>
      </div>
    </>
  );
}
