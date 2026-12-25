export const DASHBOARD_PUBLICATIONS_LIMIT = 5;

export type DashboardPublication = {
  entityType: "EVENT" | "OFFER" | "PLACE";
  entityId: string;
  title: string;
  status: string;
  coverUrl: string | null;
  /** Конец идущего продвижения; null — сейчас не продвигается. */
  boostEndsAt: string | null;
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Черновик",
  PENDING: "На проверке",
  PUBLISHED: "Опубликовано",
  PENDING_UPDATE: "Правки на проверке",
  NEEDS_REVISION: "Нужно исправить",
  REJECTED: "Отклонено",
};
export const publicationStatusLabel = (status: string) => STATUS_LABELS[status] ?? status;

/** Опубликованная карточка открывает статистику, остальные — то, что с ними делать. */
export const hasPublicationStatistics = (status: string) => status === "PUBLISHED" || status === "PENDING_UPDATE";
export const needsPublicationEdit = (status: string) => ["DRAFT", "NEEDS_REVISION", "REJECTED"].includes(status);
