/**
 * «Отменить» и «Вернуть» для плана. Единственное место, где действие с планом
 * откатывают: используют карточки и страницы событий, мест и предложений.
 */
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { toast } from "@/lib/toast";

/** Что вернуть после удаления: тело для POST /api/save/plan (присылает сервер). */
export type PlanRestore = { date: string } & Record<string, unknown>;

type Done = () => unknown;

function run(request: () => Promise<Response>, date: string, onDone?: Done) {
  void request()
    .then(async (response) => {
      if (!response.ok) throw new Error("plan_undo_failed");
      requestPlanRefetchForDate(date);
      await onDone?.();
    })
    .catch(() => {
      toast.error("Не получилось вернуть как было", {
        action: { label: "Повторить", onClick: () => run(request, date, onDone) },
      });
    });
}

const post = (body: object) => () =>
  fetch("/api/save/plan", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** Достаёт данные для «Вернуть» из ответа на удаление. */
export async function readPlanRestore(response: Response): Promise<PlanRestore | null> {
  const body = (await response.json().catch(() => null)) as { restore?: PlanRestore | null } | null;
  return body?.restore ?? null;
}

export function toastRemovedFromPlan(restore: PlanRestore | null | undefined, onDone?: Done) {
  toast("Убрали из плана", restore
    ? {
        description: typeof restore.title === "string" ? restore.title : undefined,
        descriptionClassName: "truncate",
        action: { label: "Вернуть", onClick: () => run(post(restore), restore.date, onDone) },
      }
    : undefined);
}

/**
 * «Отменить» после добавления. Запись уже была в плане — возвращаем прежнюю дату,
 * новую — удаляем. Если не знаем, новая ли она, отмену не предлагаем.
 */
export function planAddUndo(options: {
  response: { planItem?: { id?: string; created?: boolean } } | null;
  /** Перенос перезаписывает название и обложку записи — передаём их вместе с id. */
  target: { activityId: string; title?: string; coverImageUrl?: string | null } | { offerId: string } | { placeId: string } | { routeId: string };
  previous: { date: string | null; startsAt?: string | null } | null;
  date: string;
  onDone?: Done;
}): (() => void) | undefined {
  const { response, target, previous, date, onDone } = options;
  const id = response?.planItem?.id;
  if (previous) {
    const { date: previousDate, startsAt } = previous;
    if (!previousDate) return undefined;
    return () => run(post({ ...target, date: previousDate, startsAt: startsAt ?? undefined }), previousDate, onDone);
  }
  if (!id || response?.planItem?.created === false) return undefined;
  return () => run(
    () => fetch(`/api/save/plan?planItemId=${encodeURIComponent(id)}`, { method: "DELETE", credentials: "include" }),
    date,
    onDone,
  );
}
