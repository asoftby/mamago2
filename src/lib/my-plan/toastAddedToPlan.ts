import { formatPlanTargetDateShortRu } from "@/lib/date/formatPlanTargetDateRu";
import { requestOpenMyPlan } from "@/lib/my-plan/myPlanOpenIntent";
import { toast } from "@/lib/toast";

/**
 * «Добавлено в план на ср, 14 · Открыть» — «Открыть» показывает план.
 * For an event that needs pre-registration (`book`), the toast instead says
 * «Нужна предварительная запись» and its button opens the registration.
 */
export function toastAddedToPlan(dateISO: string, book?: { onBook: () => void }) {
  const title = `Добавлено в план на ${formatPlanTargetDateShortRu(dateISO)}`;
  if (book) {
    toast.success(title, {
      description: "Нужна предварительная запись",
      action: { label: "Записаться", onClick: () => book.onBook() },
      duration: 8000,
    });
    return;
  }
  toast.success(title, {
    action: { label: "Открыть", onClick: () => requestOpenMyPlan() },
  });
}
