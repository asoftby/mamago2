"use client";

import { useState, useEffect, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { ConfirmDestructiveActionDialog } from "@/components/ui/confirm-destructive-action-dialog";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ArchiveIcon, HistoryIcon } from "@/components/icons/solar";
import { StickyAddButton } from "./StickyAddButton";
import { BusinessEmptyState } from "@/components/business/ui/BusinessEmptyState";

interface BusinessContentListProps<T> {
  items: T[];
  currentView: "active" | "completed" | "archived";
  enableCompletedView?: boolean;
  emptyIcon: ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  addButtonText: string;
  addButtonHref: string;
  allowCreate?: boolean;
  renderItem: (item: T, handlers: ItemHandlers) => ReactNode;
  onDelete?: (id: string) => Promise<void>;
  onRestore?: (id: string) => Promise<void>;
  onArchive?: (id: string) => Promise<void>;
  onUnarchive?: (id: string) => Promise<void>;
  deleteEntityLabel?: string;
  archivedDeleteDescription?: string;
  getDeleteEntityName?: (item: T) => string | undefined;
  /** Как разделены элементы списка; по умолчанию — карточки с отступом. */
  itemsClassName?: string;
}

export interface ItemHandlers {
  onDelete: (id: string) => Promise<void>;
  onArchive?: (id: string) => Promise<void>;
  onUnarchive?: (id: string) => Promise<void>;
}

export function BusinessContentList<T extends { id: string }>({
  items: initialItems,
  currentView,
  enableCompletedView = false,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  addButtonText,
  addButtonHref,
  allowCreate = true,
  renderItem,
  onDelete: onDeleteProp,
  onRestore: onRestoreProp,
  onArchive: onArchiveProp,
  onUnarchive: onUnarchiveProp,
  getDeleteEntityName,
  archivedDeleteDescription,
  itemsClassName = "space-y-3",
}: BusinessContentListProps<T>) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const pendingDeleteItem =
    pendingDeleteId != null ? items.find((x) => x.id === pendingDeleteId) : null;
  const pendingDeleteName = pendingDeleteItem
    ? getDeleteEntityName?.(pendingDeleteItem)
    : undefined;

  const requestDelete = async (itemId: string) => {
    setPendingDeleteId(itemId);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async (itemId: string) => {
    if (onDeleteProp) {
      setDeleteLoading(true);
      try {
        await onDeleteProp(itemId);
        setItems((prev) => prev.filter((item) => item.id !== itemId));
        router.refresh();

        toast.success("Удалено", {
          description: pendingDeleteName
            ? `Удалено «${pendingDeleteName}».`
            : undefined,
          action: onRestoreProp
            ? {
                label: "Отменить",
                onClick: async () => {
                  try {
                    await onRestoreProp(itemId);
                    router.refresh();
                    toast.success("Восстановлено");
                  } catch {
                    toast.error("Не удалось восстановить");
                  }
                },
              }
            : undefined,
          duration: 8000,
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Не удалось удалить публикацию");
      } finally {
        setDeleteLoading(false);
        setDeleteDialogOpen(false);
        setPendingDeleteId(null);
      }
    }
  };

  const handleArchive = async (itemId: string) => {
    if (onArchiveProp) {
      await onArchiveProp(itemId);
      setItems(prev => prev.filter(item => item.id !== itemId));
      router.refresh();
    }
  };

  const handleUnarchive = async (itemId: string) => {
    if (onUnarchiveProp) {
      await onUnarchiveProp(itemId);
      setItems(prev => prev.filter(item => item.id !== itemId));
      router.refresh();
    }
  };

  const handleViewChange = (view: "active" | "completed" | "archived") => {
    const currentPath = window.location.pathname;
    router.push(`${currentPath}?view=${view}`);
  };

  const handlers: ItemHandlers = {
    onDelete: requestDelete,
    onArchive: currentView !== "archived" ? handleArchive : undefined,
    onUnarchive: currentView === "archived" ? handleUnarchive : undefined,
  };

  const tabs = [
    { view: "active" as const, label: "Активные" },
    ...(enableCompletedView ? [{ view: "completed" as const, label: "Прошедшие" }] : []),
    { view: "archived" as const, label: "Архив" },
  ];
  const renderTabs = () => (
    <SegmentedControl
      aria-label="Какие показывать"
      options={tabs.map(tab => ({ value: tab.view, label: tab.label }))}
      value={currentView}
      onChange={handleViewChange}
    />
  );

  if (items.length === 0) {
    return (
      <div className="space-y-5">
        {/* Filter Tabs */}
        {renderTabs()}

        <BusinessEmptyState
          icon={currentView === "active" ? emptyIcon : currentView === "completed" ? <HistoryIcon className="h-8 w-8" /> : <ArchiveIcon className="h-8 w-8" />}
          title={currentView === "active" ? emptyTitle : currentView === "completed" ? "Пока нет завершённых событий" : "Пока нет архивных элементов"}
          description={
            currentView === "active"
              ? emptyDescription
              : currentView === "completed" ? "События с завершившимся расписанием появятся здесь автоматически. Их страницы и история сохранятся." : "Архивные элементы будут появляться здесь, когда вы решите временно убрать их из активной работы."
          }
          ctaLabel={allowCreate && currentView === "active" ? addButtonText : undefined}
          ctaHref={allowCreate && currentView === "active" ? addButtonHref : undefined}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ConfirmDestructiveActionDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={currentView === "archived" ? "Удалить навсегда?" : "Удалить черновик?"}
        description={currentView === "archived"
          ? archivedDeleteDescription ?? "Это действие нельзя отменить."
          : "Это действие нельзя отменить."}
        confirmText={currentView === "archived" ? "Удалить навсегда" : "Удалить"}
        loading={deleteLoading}
        onConfirm={() => (pendingDeleteId ? handleDelete(pendingDeleteId) : undefined)}
        onCancel={() => setPendingDeleteId(null)}
      />
      {/* Filter Tabs */}
      {renderTabs()}

      {/* Items List */}
      <div className={itemsClassName}>
        {items.map((item) => renderItem(item, handlers))}
      </div>

      {allowCreate && currentView === "active" && <StickyAddButton label={addButtonText} href={addButtonHref} />}
    </div>
  );
}
