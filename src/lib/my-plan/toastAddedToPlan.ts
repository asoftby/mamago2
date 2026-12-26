import { formatPlanToastDateRu } from "@/lib/date/formatPlanTargetDateRu";
import { requestOpenMyPlan } from "@/lib/my-plan/myPlanOpenIntent";
import { toast } from "@/lib/toast";

/**
 * «В плане на сб, 26 декабря · Отменить», снизу название одной строкой
 * (без отмены — «Открыть» показывает план).
 * For an event that needs pre-registration (`book`), the toast instead says
 * «Нужна предварительная запись» and its button opens the registration.
 */
export function toastAddedToPlan(dateISO: string, options: { name?: string; time?: string; book?: { onBook: () => void }; undo?: () => void } = {}) {
  const { name, time, book, undo } = options;
  const title = `В плане на ${formatPlanToastDateRu(dateISO, time)}`;
  if (book) {
    toast.success(title, {
      description: "Нужна предварительная запись",
      action: { label: "Записаться", onClick: () => book.onBook() },
      duration: 8000,
    });
    return;
  }
  toast.success(title, {
    description: name,
    descriptionClassName: "truncate",
    action: undo
      ? { label: "Отменить", onClick: undo }
      : { label: "Открыть", onClick: () => requestOpenMyPlan() },
  });
}
